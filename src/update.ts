import { getVersion } from "@tauri-apps/api/app";
import { invoke } from "@tauri-apps/api/core";
import { t } from "./i18n";

type Release = { version: string; notes: string };

/** Versão que acabou de ser instalada: a próxima abertura mostra o changelog dela. */
const INSTALLED_KEY = "tillus.installedRelease";
const MODIFIERS = ["Control", "Alt", "AltGraph", "Shift", "Meta", "CapsLock"];

const box = document.getElementById("update")!;
const title = document.getElementById("update-title")!;
const notes = document.getElementById("update-notes")!;
const noButton = document.getElementById("update-no")!;
const yesButton = document.getElementById("update-yes")!;

/** Versão oferecida, enquanto a pergunta está na tela. */
let offered: Release | undefined;
/** Já usou o terminal: as teclas são dele, a pergunta só responde a clique e nada reinicia sozinho. */
let typed = false;

function show(heading: string, text: string) {
  title.textContent = heading;
  notes.textContent = text;
  noButton.textContent = t(offered ? "updateNo" : "close");
  yesButton.hidden = !offered;
  box.hidden = false;
}

function close() {
  offered = undefined;
  box.hidden = true;
}

async function install() {
  const release = offered!;
  offered = undefined;
  show(t("updating", release.version), "");
  // antes de instalar: o reinício vem logo em seguida
  localStorage.setItem(INSTALLED_KEY, JSON.stringify(release));
  try {
    await invoke("install_update");
  } catch (e) {
    localStorage.removeItem(INSTALLED_KEY);
    show(t("updateFailed"), String(e));
    return;
  }
  if (typed) show(t("updateReady", release.version), t("updateReopen"));
  else invoke("restart");
}

function answer(e: KeyboardEvent): (() => void) | undefined {
  if (!offered || typed || e.ctrlKey || e.altKey) return;
  if (e.key === "Enter" || e.key.toLowerCase() === "y") return install;
  if (e.key === "Escape" || e.key.toLowerCase() === "n") return close;
}

noButton.addEventListener("click", close);
yesButton.addEventListener("click", install);
box.addEventListener("mousedown", (e) => e.preventDefault()); // não tira o foco do terminal
// captura na janela, antes do xterm, para a resposta não chegar ao shell
window.addEventListener(
  "keydown",
  (e) => {
    if (MODIFIERS.includes(e.key)) return;
    const action = answer(e);
    if (action) {
      e.preventDefault();
      e.stopImmediatePropagation();
      action();
      return;
    }
    typed = true;
    if (offered) notes.textContent = "";
  },
  true,
);

export async function checkUpdate() {
  const installed: Release | null = JSON.parse(localStorage.getItem(INSTALLED_KEY) ?? "null");
  if (installed?.version === (await getVersion())) {
    localStorage.removeItem(INSTALLED_KEY);
    show(t("updated", installed.version), installed.notes);
    return;
  }
  const release = await invoke<Release | null>("check_update");
  if (!release) return;
  offered = release;
  show(t("updateAvailable", release.version), typed ? "" : t("updateHint"));
}
