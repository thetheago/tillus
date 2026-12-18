#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use portable_pty::{native_pty_system, Child, CommandBuilder, MasterPty, PtySize};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::io::{Read, Write};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_updater::{Update, UpdaterExt};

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
    ui_scale: f32,
    opacity: f32,
    padding: u16,
    show_hosts: bool,
    shell: Option<String>,
    keybindings: HashMap<String, String>,
}

impl Default for Config {
    fn default() -> Self {
        Config {
            theme: "tillus".into(),
            font_family: "JetBrains Mono".into(),
            font_size: 13,
            ui_scale: 1.0,
            opacity: 0.92,
            padding: 6,
            show_hosts: false,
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

/// Host salvo pelo Tillus. Só endereço: senha e chave privada nunca passam por aqui.
#[derive(Serialize, Deserialize, Debug, PartialEq, Clone, Default)]
#[serde(rename_all = "camelCase")]
struct Host {
    name: String,
    host: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    user: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    port: Option<u16>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    identity_file: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    group: Option<String>,
}

#[derive(Serialize, Deserialize, Default)]
#[serde(default)]
struct HostsFile {
    hosts: Vec<Host>,
}

fn hosts_path() -> std::path::PathBuf {
    config_path().with_file_name("hosts.json")
}

#[tauri::command]
fn load_hosts() -> Result<Vec<Host>, String> {
    match std::fs::read_to_string(hosts_path()) {
        // JSON inválido é erro: o front não salva por cima e os hosts do usuário não se perdem
        Ok(text) => serde_json::from_str::<HostsFile>(&text).map(|f| f.hosts).map_err(|e| format!("hosts.json inválido: {e}")),
        Err(_) => Ok(Vec::new()),
    }
}

#[tauri::command]
fn save_hosts(hosts: Vec<Host>) -> Result<(), String> {
    let path = hosts_path();
    std::fs::create_dir_all(path.parent().unwrap()).map_err(|e| e.to_string())?;
    let text = serde_json::to_string_pretty(&HostsFile { hosts }).map_err(|e| e.to_string())?;
    // grava num temporário e renomeia: uma queda no meio não deixa o arquivo pela metade
    let tmp = path.with_extension("json.tmp");
    let mut options = std::fs::OpenOptions::new();
    options.write(true).create(true).truncate(true);
    // já nasce 600: a lista de servidores não fica legível para outros usuários nem por um instante
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
    let mut file = options.open(&tmp).map_err(|e| e.to_string())?;
    file.write_all((text + "\n").as_bytes()).map_err(|e| e.to_string())?;
    #[cfg(unix)]
    {
        // `mode` só vale na criação: um .tmp que sobrou de antes mantém a permissão antiga
        use std::os::unix::fs::PermissionsExt;
        file.set_permissions(std::fs::Permissions::from_mode(0o600)).map_err(|e| e.to_string())?;
    }
    drop(file);
    std::fs::rename(tmp, path).map_err(|e| e.to_string())
}

/// Valor que vira argumento do ssh: vazio, com espaço ou começando com "-" (viraria opção, ex.: -oProxyCommand) é recusado.
fn valid_ssh_arg(s: &str) -> bool {
    !s.is_empty() && !s.starts_with('-') && !s.chars().any(|c| c.is_whitespace() || c.is_control())
}

/// argv do ssh para o host. Roda sem shell no meio: nada aqui é interpretado.
fn ssh_argv(h: &Host) -> Result<Vec<String>, String> {
    let filled = |o: &Option<String>| o.as_deref().map(str::trim).filter(|s| !s.is_empty()).map(String::from);
    let host = h.host.trim();
    if !valid_ssh_arg(host) {
        return Err(format!("host inválido: {host:?}"));
    }
    let mut argv = vec!["ssh".to_string()];
    if let Some(port) = h.port {
        argv.extend(["-p".into(), port.to_string()]);
    }
    if let Some(key) = filled(&h.identity_file) {
        argv.extend(["-i".into(), key]);
    }
    argv.push("--".into());
    match filled(&h.user) {
        Some(user) if !valid_ssh_arg(&user) || user.contains('@') => return Err(format!("usuário inválido: {user:?}")),
        Some(user) => argv.push(format!("{user}@{host}")),
        None => argv.push(host.into()),
    }
    Ok(argv)
}

#[tauri::command]
fn ssh_command(host: Host) -> Result<Vec<String>, String> {
    ssh_argv(&host)
}

/// `*` e `?` só no último pedaço do caminho, que é como o Include costuma ser usado (ex.: ~/.ssh/config.d/*).
fn wildcard(pat: &[u8], s: &[u8]) -> bool {
    match (pat.first(), s.first()) {
        (None, _) => s.is_empty(),
        (Some(b'*'), _) => wildcard(&pat[1..], s) || (!s.is_empty() && wildcard(pat, &s[1..])),
        (Some(b'?'), Some(_)) => wildcard(&pat[1..], &s[1..]),
        (Some(p), Some(c)) if p == c => wildcard(&pat[1..], &s[1..]),
        _ => false,
    }
}

fn expand_include(arg: &str, ssh_dir: &std::path::Path, home: &std::path::Path) -> Vec<std::path::PathBuf> {
    let path = match arg.strip_prefix("~/") {
        Some(rest) => home.join(rest),
        None => ssh_dir.join(arg), // join com caminho absoluto devolve o próprio caminho
    };
    let name = path.file_name().and_then(|n| n.to_str()).unwrap_or_default();
    if !name.contains(['*', '?']) {
        return vec![path];
    }
    let Some(Ok(entries)) = path.parent().map(std::fs::read_dir) else { return Vec::new() };
    let mut found: Vec<_> = entries.flatten().map(|e| e.path()).filter(|p| p.file_name().and_then(|n| n.to_str()).is_some_and(|n| wildcard(name.as_bytes(), n.as_bytes()))).collect();
    found.sort();
    found
}

/// Aliases das linhas `Host` do arquivo e dos que ele inclui. Padrões (com * ? !) não são hosts de verdade e ficam de fora.
fn collect_ssh_hosts(file: &std::path::Path, ssh_dir: &std::path::Path, home: &std::path::Path, depth: u8, out: &mut Vec<String>) {
    let Ok(text) = std::fs::read_to_string(file) else { return };
    for line in text.lines() {
        let line = line.trim();
        let (key, rest) = line.split_once(|c: char| c.is_whitespace() || c == '=').unwrap_or((line, ""));
        let args = rest.trim_start_matches(|c: char| c.is_whitespace() || c == '=').split_whitespace().map(|a| a.trim_matches('"'));
        match key.to_ascii_lowercase().as_str() {
            "host" => {
                for alias in args.filter(|a| !a.contains(['*', '?', '!']) && valid_ssh_arg(a)) {
                    if !out.iter().any(|h| h == alias) {
                        out.push(alias.to_string());
                    }
                }
            }
            "include" if depth < 8 => {
                for arg in args {
                    for inc in expand_include(arg, ssh_dir, home) {
                        collect_ssh_hosts(&inc, ssh_dir, home, depth + 1, out);
                    }
                }
            }
            _ => {}
        }
    }
}

#[tauri::command]
fn ssh_config_hosts() -> Vec<String> {
    let home = std::path::PathBuf::from(std::env::var("HOME").unwrap_or_default());
    let ssh_dir = home.join(".ssh");
    let mut out = Vec::new();
    collect_ssh_hosts(&ssh_dir.join("config"), &ssh_dir, &home, 0, &mut out);
    out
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

fn process_cwd(pid: u32) -> Option<std::path::PathBuf> {
    std::fs::read_link(format!("/proc/{pid}/cwd")).ok()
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
    cwd_from: Option<u32>,
) -> Result<(), String> {
    // aba/split novo abre onde o shell do painel de origem está agora
    let source_pid = cwd_from.and_then(|from| state.0.lock().unwrap().get(&from)?.child.process_id());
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
    // os hooks do Claude escrevem o status (OSC) direto neste tty: ele chega só ao painel certo
    if let Some(tty) = pair.master.tty_name() {
        cmd.env("TILLUS_TTY", tty);
    }
    // "abrir terminal aqui" do gerenciador de arquivos chega como diretório atual do processo
    let dir = source_pid.and_then(process_cwd).or_else(|| std::env::current_dir().ok()).or_else(|| std::env::var_os("HOME").map(Into::into));
    if let Some(dir) = dir {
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
        let _ = app.emit(&format!("pty-exit-{id}"), exit_code(&app, id));
    });
    Ok(())
}

/// Código de saída do processo do painel. O fim da leitura pode chegar um pouco antes do processo terminar: espera até 1s.
fn exit_code(app: &AppHandle, id: u32) -> Option<u32> {
    for _ in 0..20 {
        if let Some(status) = app.state::<Sessions>().0.lock().unwrap().get_mut(&id)?.child.try_wait().ok()? {
            return Some(status.exit_code());
        }
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    None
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

/// Hooks do Claude Code que mandam o estado da sessão ao painel. Fora do Tillus `$TILLUS_TTY` não existe e o hook não faz nada.
const CLAUDE_HOOKS: [(&str, &str, &str); 6] = [
    ("UserPromptSubmit", "", "working"),
    ("PreToolUse", "", "working"),
    ("PostToolUse", "", "working"),
    ("Notification", "permission_prompt", "ask"),
    ("Stop", "", "done"),
    ("SessionEnd", "", "off"),
];
const CLAUDE_HOOK_MARK: &str = "TILLUS_TTY";

fn claude_settings_path() -> std::path::PathBuf {
    std::path::PathBuf::from(std::env::var("HOME").unwrap_or_default()).join(".claude/settings.json")
}

fn is_tillus_hook(entry: &serde_json::Value) -> bool {
    entry["hooks"].as_array().is_some_and(|hs| hs.iter().any(|h| h["command"].as_str().is_some_and(|c| c.contains(CLAUDE_HOOK_MARK))))
}

/// Tira os hooks do Tillus de `settings` e, se `enable`, coloca de novo; o resto do arquivo fica como estava.
fn set_tillus_hooks(settings: &mut serde_json::Value, enable: bool) -> Result<(), String> {
    let hooks = settings
        .as_object_mut()
        .ok_or("settings.json não é um objeto")?
        .entry("hooks")
        .or_insert_with(|| serde_json::json!({}))
        .as_object_mut()
        .ok_or("\"hooks\" do settings.json não é um objeto")?;
    for entries in hooks.values_mut().filter_map(|l| l.as_array_mut()) {
        entries.retain(|e| !is_tillus_hook(e));
    }
    if enable {
        for (event, matcher, state) in CLAUDE_HOOKS {
            let command = format!(r#"[ -w "${CLAUDE_HOOK_MARK}" ] && printf '\033]7766;{state}\007' > "${CLAUDE_HOOK_MARK}" || true"#);
            let entry = serde_json::json!({ "matcher": matcher, "hooks": [{ "type": "command", "command": command }] });
            let list = hooks.entry(event).or_insert_with(|| serde_json::json!([]));
            list.as_array_mut().ok_or(format!("hooks.{event} não é uma lista"))?.push(entry);
        }
    }
    hooks.retain(|_, l| l.as_array().is_none_or(|a| !a.is_empty()));
    if hooks.is_empty() {
        settings.as_object_mut().unwrap().remove("hooks");
    }
    Ok(())
}

fn read_claude_settings() -> Result<serde_json::Value, String> {
    match std::fs::read_to_string(claude_settings_path()) {
        // JSON inválido é erro: sobrescrever apagaria a config do usuário
        Ok(text) => serde_json::from_str(&text).map_err(|e| format!("~/.claude/settings.json inválido: {e}")),
        Err(_) => Ok(serde_json::json!({})),
    }
}

#[tauri::command]
fn claude_integration() -> bool {
    read_claude_settings().is_ok_and(|s| s["hooks"].as_object().is_some_and(|m| m.values().flat_map(|l| l.as_array()).flatten().any(is_tillus_hook)))
}

#[tauri::command]
fn set_claude_integration(enabled: bool) -> Result<(), String> {
    let mut settings = read_claude_settings()?;
    set_tillus_hooks(&mut settings, enabled)?;
    let path = claude_settings_path();
    std::fs::create_dir_all(path.parent().unwrap()).map_err(|e| e.to_string())?;
    let text = serde_json::to_string_pretty(&settings).map_err(|e| e.to_string())?;
    std::fs::write(path, text + "\n").map_err(|e| e.to_string())
}

/// Link clicado no terminal. Saída do terminal não é confiável: só abre http(s).
#[tauri::command]
fn open_url(url: String) -> Result<(), String> {
    if !url.starts_with("http://") && !url.starts_with("https://") {
        return Err("só http(s)".into());
    }
    std::process::Command::new("xdg-open").arg(url).spawn().map(|_| ()).map_err(|e| e.to_string())
}

/// Copia pela área de transferência do GTK: no WebKitGTK o `navigator.clipboard` fica bloqueado para o JS.
#[tauri::command]
fn copy_text(app: tauri::AppHandle, text: String) -> Result<(), String> {
    app.run_on_main_thread(move || gtk::Clipboard::get(&gtk::gdk::SELECTION_CLIPBOARD).set_text(&text)).map_err(|e| e.to_string())
}

#[derive(Serialize)]
struct Release {
    version: String,
    notes: String,
}

async fn find_update(app: &AppHandle) -> Result<Option<Update>, String> {
    app.updater().map_err(|e| e.to_string())?.check().await.map_err(|e| e.to_string())
}

#[tauri::command]
async fn check_update(app: AppHandle) -> Result<Option<Release>, String> {
    Ok(find_update(&app).await?.map(|u| Release { version: u.version, notes: u.body.unwrap_or_default() }))
}

/// A atualização fica na pasta do usuário, para não pedir senha. O /usr/bin/tillus do .deb passa a vez para ela (ver `run_updated`).
fn updated_binary() -> std::path::PathBuf {
    let dir = std::env::var("XDG_DATA_HOME").unwrap_or_else(|_| format!("{}/.local/share", std::env::var("HOME").unwrap_or_default()));
    std::path::PathBuf::from(dir).join("tillus/tillus")
}

fn save_updated_binary(binary: &std::path::Path, bytes: &[u8], version: &str) -> std::io::Result<()> {
    use std::os::unix::fs::PermissionsExt;
    std::fs::create_dir_all(binary.parent().unwrap())?;
    // temporário + rename: o binário em uso não pode ser sobrescrito, e uma queda no meio não deixa um pela metade
    let tmp = binary.with_extension("tmp");
    std::fs::write(&tmp, bytes)?;
    std::fs::set_permissions(&tmp, std::fs::Permissions::from_mode(0o755))?;
    std::fs::rename(tmp, binary)?;
    std::fs::write(binary.with_extension("version"), version)
}

/// Troca este processo pela versão atualizada, se ela for mais nova. Um .deb mais novo que ela continua valendo.
fn run_updated(current: &semver::Version) {
    use std::os::unix::process::CommandExt;
    let binary = updated_binary();
    let Ok(version) = std::fs::read_to_string(binary.with_extension("version")) else { return };
    if version.parse().is_ok_and(|v| *current < v) {
        // só retorna se falhar: aí segue com a versão instalada
        let error = std::process::Command::new(binary).args(std::env::args_os().skip(1)).exec();
        eprintln!("tillus: não abriu a versão atualizada ({error})");
    }
}

/// Baixa, confere a assinatura e guarda o binário novo.
#[tauri::command]
async fn install_update(app: AppHandle) -> Result<(), String> {
    let update = find_update(&app).await?.ok_or("nenhuma atualização disponível")?;
    let bytes = update.download(|_, _| {}, || {}).await.map_err(|e| e.to_string())?;
    save_updated_binary(&updated_binary(), &bytes, &update.version).map_err(|e| e.to_string())
}

#[tauri::command]
fn restart(app: AppHandle) {
    app.restart()
}

fn main() {
    let context = tauri::generate_context!();
    run_updated(&context.package_info().version);
    // aberto via x-terminal-emulator, o WM_CLASS viraria esse nome e não casaria com o StartupWMClass do .desktop
    #[cfg(target_os = "linux")]
    gtk::glib::set_prgname(Some("tillus"));
    // o monitor de vblank DRM do WebKit abre todo /dev/dri/card*: em notebook híbrido isso acorda a GPU dedicada (~2s)
    #[cfg(target_os = "linux")]
    if std::env::var_os("WEBKIT_FORCE_VBLANK_TIMER").is_none() {
        std::env::set_var("WEBKIT_FORCE_VBLANK_TIMER", "1");
    }
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(Sessions::default())
        .invoke_handler(tauri::generate_handler![load_config, save_config, load_hosts, save_hosts, ssh_command, ssh_config_hosts, system_language, startup_command, claude_integration, set_claude_integration, open_url, copy_text, check_update, install_update, restart, pty_spawn, pty_write, pty_resize, pty_kill])
        .run(context)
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
    fn atualizacao_troca_o_binario_e_a_versao() {
        use std::os::unix::fs::PermissionsExt;
        let dir = std::env::temp_dir().join(format!("tillus-upd-{}", std::process::id()));
        let binary = dir.join("tillus/tillus");
        save_updated_binary(&binary, b"velho", "0.1.0").unwrap();
        save_updated_binary(&binary, b"novo", "0.2.0").unwrap();
        let mode = std::fs::metadata(&binary).unwrap().permissions().mode() & 0o777;
        let (content, version) = (std::fs::read(&binary).unwrap(), std::fs::read_to_string(binary.with_extension("version")).unwrap());
        std::fs::remove_dir_all(&dir).unwrap();
        assert_eq!((content.as_slice(), version.as_str(), mode), (&b"novo"[..], "0.2.0", 0o755));
    }

    #[test]
    fn cwd_do_processo() {
        assert_eq!(process_cwd(std::process::id()), std::env::current_dir().ok());
        assert_eq!(process_cwd(u32::MAX), None);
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
    fn hooks_do_claude_preservam_os_do_usuario() {
        let user_hook = serde_json::json!({ "matcher": "", "hooks": [{ "type": "command", "command": "~/meu-hook.sh" }] });
        let mut s = serde_json::json!({ "model": "opus", "hooks": { "Stop": [user_hook.clone()] } });
        set_tillus_hooks(&mut s, true).unwrap();
        set_tillus_hooks(&mut s, true).unwrap(); // ligar duas vezes não duplica
        assert_eq!(s["hooks"]["Stop"].as_array().unwrap().len(), 2);
        assert_eq!(s["hooks"].as_object().unwrap().len(), CLAUDE_HOOKS.len());
        set_tillus_hooks(&mut s, false).unwrap();
        assert_eq!(s, serde_json::json!({ "model": "opus", "hooks": { "Stop": [user_hook] } }));

        let mut vazio = serde_json::json!({ "model": "opus" });
        set_tillus_hooks(&mut vazio, true).unwrap();
        set_tillus_hooks(&mut vazio, false).unwrap();
        assert_eq!(vazio, serde_json::json!({ "model": "opus" }));
    }

    #[test]
    fn argv_do_ssh() {
        let h = Host { name: "x".into(), host: " srv.local ".into(), user: Some("root".into()), port: Some(2222), identity_file: Some("~/.ssh/k".into()), group: None };
        assert_eq!(ssh_argv(&h).unwrap(), ["ssh", "-p", "2222", "-i", "~/.ssh/k", "--", "root@srv.local"]);
        let so_host = Host { host: "srv".into(), user: Some(" ".into()), identity_file: Some(String::new()), ..Host::default() };
        assert_eq!(ssh_argv(&so_host).unwrap(), ["ssh", "--", "srv"]);
    }

    #[test]
    fn ssh_recusa_argumento_que_vira_opcao() {
        for host in ["-oProxyCommand=sh", "", "a b", "a\nb"] {
            assert!(ssh_argv(&Host { host: host.into(), ..Host::default() }).is_err(), "{host:?}");
        }
        for user in ["-l", "a@b", "a b"] {
            assert!(ssh_argv(&Host { host: "srv".into(), user: Some(user.into()), ..Host::default() }).is_err(), "{user:?}");
        }
    }

    #[test]
    fn hosts_json_sem_campos_opcionais() {
        let f: HostsFile = serde_json::from_str(r#"{"hosts":[{"name":"a","host":"b"}]}"#).unwrap();
        assert_eq!(f.hosts, [Host { name: "a".into(), host: "b".into(), ..Host::default() }]);
        assert_eq!(serde_json::to_string(&f.hosts[0]).unwrap(), r#"{"name":"a","host":"b"}"#);
    }

    #[test]
    fn coringa_do_include() {
        assert!(wildcard(b"*.conf", b"work.conf"));
        assert!(wildcard(b"*", b"x"));
        assert!(wildcard(b"h?st", b"host"));
        assert!(!wildcard(b"*.conf", b"work.conf.bak"));
    }

    #[test]
    fn hosts_do_ssh_config_com_include() {
        let dir = std::env::temp_dir().join(format!("tillus-ssh-{}", std::process::id()));
        let ssh = dir.join(".ssh");
        std::fs::create_dir_all(ssh.join("config.d")).unwrap();
        std::fs::write(ssh.join("config"), "Host *\n  ServerAliveInterval 30\nHost prod staging\n  User deploy\nhost=db\nInclude config.d/*\nInclude ~/.ssh/nao-existe\nHost prod !bad -x\n").unwrap();
        std::fs::write(ssh.join("config.d/work"), "Host \"work-vm\" bastion-?\n").unwrap();
        let mut out = Vec::new();
        collect_ssh_hosts(&ssh.join("config"), &ssh, &dir, 0, &mut out);
        std::fs::remove_dir_all(&dir).unwrap();
        assert_eq!(out, ["prod", "staging", "db", "work-vm"]);
    }

    #[test]
    fn include_recursivo_para() {
        let dir = std::env::temp_dir().join(format!("tillus-loop-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("config"), "Host a\nInclude config\n").unwrap();
        let mut out = Vec::new();
        collect_ssh_hosts(&dir.join("config"), &dir, &dir, 0, &mut out);
        std::fs::remove_dir_all(&dir).unwrap();
        assert_eq!(out, ["a"]);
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
