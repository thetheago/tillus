#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use portable_pty::{native_pty_system, Child, CommandBuilder, MasterPty, PtySize};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::io::{Read, Write};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, State};

struct Session {
    master: Box<dyn MasterPty + Send>,
    writer: Box<dyn Write + Send>,
    child: Box<dyn Child + Send + Sync>,
}

#[derive(Default)]
struct Sessions(Mutex<HashMap<u32, Session>>);

#[derive(Serialize, Deserialize, Debug, PartialEq)]
#[serde(default, rename_all = "camelCase")]
struct Config {
    theme: String,
    font_family: String,
    font_size: u16,
    opacity: f32,
    padding: u16,
    shell: Option<String>,
    keybindings: HashMap<String, String>,
}

impl Default for Config {
    fn default() -> Self {
        Config {
            theme: "tillus".into(),
            font_family: "JetBrains Mono".into(),
            font_size: 13,
            opacity: 0.92,
            padding: 6,
            shell: None,
            keybindings: HashMap::new(),
        }
    }
}

fn parse_config(text: &str) -> Config {
    serde_json::from_str(text).unwrap_or_else(|e| {
        eprintln!("tillus: config inválida ({e}), usando padrão");
        Config::default()
    })
}

fn config_path() -> std::path::PathBuf {
    let dir = std::env::var("XDG_CONFIG_HOME")
        .unwrap_or_else(|_| format!("{}/.config", std::env::var("HOME").unwrap_or_default()));
    std::path::PathBuf::from(dir).join("tillus/config.json")
}

#[tauri::command]
fn load_config() -> Config {
    match std::fs::read_to_string(config_path()) {
        Ok(text) => parse_config(&text),
        Err(_) => Config::default(),
    }
}

#[tauri::command]
fn save_config(config: Config) -> Result<(), String> {
    let path = config_path();
    std::fs::create_dir_all(path.parent().unwrap()).map_err(|e| e.to_string())?;
    let text = serde_json::to_string_pretty(&config).map_err(|e| e.to_string())?;
    std::fs::write(path, text).map_err(|e| e.to_string())
}

/// Tira de `pending` o maior prefixo UTF-8 completo; um caractere cortado no fim da leitura fica para a próxima.
fn take_utf8(pending: &mut Vec<u8>) -> String {
    let valid = match std::str::from_utf8(pending) {
        Err(e) if e.error_len().is_none() => e.valid_up_to(),
        _ => pending.len(),
    };
    let text = String::from_utf8_lossy(&pending[..valid]).into_owned();
    pending.drain(..valid);
    text
}

/// Idioma da interface na ordem do gettext. O navigator.language do WebKit segue o LC_CTYPE, que não é o idioma da UI.
fn ui_language(get: impl Fn(&str) -> Option<String>) -> String {
    ["LANGUAGE", "LC_ALL", "LC_MESSAGES", "LANG"]
        .iter()
        .filter_map(|k| get(k))
        .find(|v| !v.is_empty())
        .unwrap_or_default()
}

#[tauri::command]
fn system_language() -> String {
    ui_language(|k| std::env::var(k).ok())
}

/// Comando passado com `-e` (convenção do x-terminal-emulator): tudo depois dele.
fn command_from_args(args: &[String]) -> Option<Vec<String>> {
    let pos = args.iter().position(|a| a == "-e" || a == "-x")?;
    let cmd = args[pos + 1..].to_vec();
    (!cmd.is_empty()).then_some(cmd)
}

#[tauri::command]
fn startup_command() -> Option<Vec<String>> {
    command_from_args(&std::env::args().collect::<Vec<_>>())
}

// O id vem do front para ele poder escutar os eventos antes do shell começar a escrever.
#[tauri::command]
fn pty_spawn(
    app: AppHandle,
    state: State<Sessions>,
    id: u32,
    cols: u16,
    rows: u16,
    shell: Option<String>,
    command: Option<Vec<String>>,
) -> Result<(), String> {
    let pair = native_pty_system()
        .openpty(PtySize { rows, cols, pixel_width: 0, pixel_height: 0 })
        .map_err(|e| e.to_string())?;
    let shell = shell.or_else(|| std::env::var("SHELL").ok()).unwrap_or_else(|| "/bin/bash".into());
    let mut cmd = match command {
        Some(argv) => CommandBuilder::from_argv(argv.into_iter().map(Into::into).collect()),
        None => CommandBuilder::new(shell),
    };
    cmd.env("TERM", "xterm-256color");
    cmd.env("COLORTERM", "truecolor");
    // "abrir terminal aqui" do gerenciador de arquivos chega como diretório atual do processo
    if let Some(dir) = std::env::current_dir().ok().or_else(|| std::env::var_os("HOME").map(Into::into)) {
        cmd.cwd(dir);
    }
    let child = pair.slave.spawn_command(cmd).map_err(|e| e.to_string())?;
    drop(pair.slave);
    let mut reader = pair.master.try_clone_reader().map_err(|e| e.to_string())?;
    let writer = pair.master.take_writer().map_err(|e| e.to_string())?;
    state.0.lock().unwrap().insert(id, Session { master: pair.master, writer, child });

    std::thread::spawn(move || {
        let mut buf = [0u8; 8192];
        let mut pending = Vec::new();
        while let Ok(n @ 1..) = reader.read(&mut buf) {
            pending.extend_from_slice(&buf[..n]);
            let _ = app.emit(&format!("pty-data-{id}"), take_utf8(&mut pending));
        }
        let _ = app.emit(&format!("pty-exit-{id}"), ());
    });
    Ok(())
}

#[tauri::command]
fn pty_write(state: State<Sessions>, id: u32, data: String) -> Result<(), String> {
    let mut map = state.0.lock().unwrap();
    let s = map.get_mut(&id).ok_or("sessão não existe")?;
    s.writer.write_all(data.as_bytes()).map_err(|e| e.to_string())?;
    s.writer.flush().map_err(|e| e.to_string())
}

#[tauri::command]
fn pty_resize(state: State<Sessions>, id: u32, cols: u16, rows: u16) -> Result<(), String> {
    let map = state.0.lock().unwrap();
    let s = map.get(&id).ok_or("sessão não existe")?;
    s.master
        .resize(PtySize { rows, cols, pixel_width: 0, pixel_height: 0 })
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn pty_kill(state: State<Sessions>, id: u32) {
    let session = state.0.lock().unwrap().remove(&id);
    if let Some(mut s) = session {
        let _ = s.child.kill();
        let _ = s.child.wait();
    }
}

fn main() {
    // aberto via x-terminal-emulator, o WM_CLASS viraria esse nome e não casaria com o StartupWMClass do .desktop
    #[cfg(target_os = "linux")]
    glib::set_prgname(Some("tillus"));
    tauri::Builder::default()
        .manage(Sessions::default())
        .invoke_handler(tauri::generate_handler![load_config, save_config, system_language, startup_command, pty_spawn, pty_write, pty_resize, pty_kill])
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o Tillus");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn config_parcial_mescla_com_padrao() {
        let c = parse_config(r#"{"fontSize": 16, "theme": "nord"}"#);
        assert_eq!(c.font_size, 16);
        assert_eq!(c.theme, "nord");
        assert_eq!(c.font_family, Config::default().font_family);
    }

    #[test]
    fn config_salva_e_lida_de_volta() {
        let c = Config { font_size: 15, opacity: 0.8, theme: "nord".into(), ..Config::default() };
        assert_eq!(parse_config(&serde_json::to_string_pretty(&c).unwrap()), c);
    }

    #[test]
    fn config_invalida_cai_no_padrao() {
        assert_eq!(parse_config("{ quebrado"), Config::default());
    }

    #[test]
    fn comando_depois_do_e() {
        let args = |v: &[&str]| v.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        assert_eq!(command_from_args(&args(&["tillus", "-e", "htop", "-d", "5"])), Some(args(&["htop", "-d", "5"])));
        assert_eq!(command_from_args(&args(&["tillus"])), None);
        assert_eq!(command_from_args(&args(&["tillus", "-e"])), None);
    }

    #[test]
    fn idioma_da_ui_ignora_lc_ctype() {
        let env = |k: &str| match k {
            "LANGUAGE" => Some(String::new()),
            "LC_CTYPE" => Some("pt_BR.UTF-8".into()),
            "LC_MESSAGES" => Some("en_US.UTF-8".into()),
            _ => None,
        };
        assert_eq!(ui_language(env), "en_US.UTF-8");
    }

    #[test]
    fn utf8_cortado_espera_proxima_leitura() {
        let mut p = "olá".as_bytes().to_vec();
        p.pop(); // corta o meio do "á"
        assert_eq!(take_utf8(&mut p), "ol");
        p.push(0xA1);
        assert_eq!(take_utf8(&mut p), "á");
        assert!(p.is_empty());
    }
}
