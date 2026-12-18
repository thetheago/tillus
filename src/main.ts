import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { getVersion } from "@tauri-apps/api/app";
import "@xterm/xterm/css/xterm.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/600.css";
import "./style.css";
import { Pane, type PaneActions } from "./pane";
import { getTheme, themes, xtermTheme } from "./themes";
import { setLanguage, t, translatePage } from "./i18n";
import { initHosts, showHosts } from "./hosts";
import { checkUpdate } from "./update";

type Config = {
  theme: string;
  fontFamily: string;
  fontSize: number;
  uiScale: number;
  opacity: number;
  padding: number;
  showHosts: boolean;
  shell: string | null;
  keybindings: Record<string, string>;
};

type Tab = { root: HTMLElement; button: HTMLElement; focused?: Pane; name?: string };
/** Sessão que abre rodando um comando em vez do shell (ex.: ssh de um host salvo). */
type Launch = { command: string[]; name: string };

const defaultKeys: Record<string, string> = {
  newTab: "Ctrl+Shift+T",
  closePane: "Ctrl+Shift+W",
  splitRight: "Ctrl+Alt+R",
  splitDown: "Ctrl+Alt+D",
  focusLeft: "Alt+ArrowLeft",
  focusRight: "Alt+ArrowRight",
  focusUp: "Alt+ArrowUp",
  focusDown: "Alt+ArrowDown",
  nextTab: "Ctrl+PageDown",
  prevTab: "Ctrl+PageUp",
  copy: "Ctrl+Shift+C",
};

const config = await invoke<Config>("load_config");
// `tillus -e cmd`: só o primeiro terminal roda o comando, os seguintes abrem o shell
let startupCommand = await invoke<string[] | null>("startup_command");
const openedWithCommand = startupCommand !== null;
let termTheme = xtermTheme(getTheme(config.theme));
setLanguage(await invoke<string>("system_language"));
translatePage();
const sessionsEl = document.getElementById("sessions")!;
const crumb = document.getElementById("crumb")!;
const workspace = document.getElementById("workspace")!;
const panes = new Map<HTMLElement, Pane>();
const tabs: Tab[] = [];
let current: Tab | undefined;

const style = document.documentElement.style;
style.setProperty("--padding", `${config.padding}px`);

/** O zoom do webview também aumenta o terminal: divide a fonte para ela ficar no tamanho escolhido. */
const termFontSize = () => config.fontSize / config.uiScale;

/** Aplica tema, fonte, escala e opacidade da config na interface e em todos os terminais abertos. */
function applyAppearance() {
  getCurrentWebview().setZoom(config.uiScale).catch((e) => console.error("tillus: não aplicou a escala", e));
  const theme = getTheme(config.theme);
  termTheme = xtermTheme(theme);
  style.setProperty("--bg", theme.bg);
  style.setProperty("--fg", theme.fg);
  style.setProperty("--accent", theme.accent);
  style.setProperty("--opacity", String(config.opacity));
  for (const p of panes.values()) {
    p.term.options.theme = termTheme;
    p.term.options.fontSize = termFontSize();
    p.refit();
  }
}
applyAppearance();

const actions: PaneActions = {
  close: closePane,
  focus(p) {
    const tab = tabOf(p.el);
    tab.focused?.el.classList.remove("focused");
    p.el.classList.add("focused");
    tab.focused = p;
    updateTab(tab);
  },
  claudeChanged: (p) => updateTab(tabOf(p.el)),
};

/** `from`: painel cujo diretório atual o novo herda. `launch`: comando no lugar do shell. */
function newPane(from?: Pane, launch?: Launch): Pane {
  const command = launch?.command ?? startupCommand;
  startupCommand = null;
  const p = new Pane(
    { fontFamily: config.fontFamily, fontSize: termFontSize(), theme: termTheme, shell: config.shell, command, cwdFrom: from?.id, keepOnError: !!launch },
    actions,
  );
  panes.set(p.el, p);
  p.term.onTitleChange(() => {
    const tab = tabOf(p.el);
    if (tab.focused === p) updateTab(tab);
  });
  return p;
}

function tabOf(el: HTMLElement): Tab {
  return tabs.find((t) => t.root.contains(el))!;
}

/** Atualiza o item da sessão na lateral: nome, contagem e miniatura do layout. */
function updateTab(tab: Tab) {
  const title = tab.focused?.title ?? "Terminal";
  const paneEls = [...tab.root.querySelectorAll<HTMLElement>(".pane")];
  const nameEl = tab.button.querySelector<HTMLElement>(".name")!;
  if (!nameEl.isContentEditable) nameEl.textContent = tab.name ?? title;
  tab.button.querySelector("small")!.textContent = paneEls.length === 1 ? t("oneTerminal") : t("terminals", paneEls.length);
  if (tab === current) crumb.textContent = title;

  const states = paneEls.map((el) => el.dataset.claude);
  setClaude(tab.button, ["ask", "done", "working"].find((st) => states.includes(st)));

  const thumb = tab.button.querySelector(".thumb")!;
  const box = tab.root.getBoundingClientRect();
  // aba escondida tem tamanho 0: mantém a geometria que já tinha e só repinta o status
  if (box.width) {
    const cells = paneEls.map((el) => {
      const r = el.getBoundingClientRect();
      const x = 3 + ((r.left - box.left) / box.width) * 23;
      const y = 3 + ((r.top - box.top) / box.height) * 15;
      const w = (r.width / box.width) * 23 - 1;
      const h = (r.height / box.height) * 15 - 1;
      const cls = el === tab.focused?.el ? "cell focused" : "cell";
      return `<rect class="${cls}" x="${x}" y="${y}" width="${w}" height="${h}" rx="1.5"/>`;
    });
    thumb.innerHTML = `<rect class="frame" x="0.5" y="0.5" width="27" height="19" rx="3"/>${cells.join("")}`;
  }
  thumb.querySelectorAll<SVGElement>(".cell").forEach((cell, i) => setClaude(cell, states[i]));
}

function setClaude(el: HTMLElement | SVGElement, state: string | undefined) {
  if (state) el.dataset.claude = state;
  else delete el.dataset.claude;
}

function newTab(launch?: Launch) {
  const root = document.createElement("div");
  root.className = "tab-root";
  workspace.append(root);

  const button = document.createElement("div");
  button.className = "session";
  button.innerHTML = `
    <svg class="thumb" viewBox="0 0 28 20"></svg>
    <div class="meta"><span class="name" title="${t("rename")}">Terminal</span><small>${t("oneTerminal")}</small></div>
    <span class="claude-dot"></span>
    <button title="${t("closeSession")}"><svg viewBox="0 0 16 16"><path d="M4 4l8 8M12 4l-8 8"/></svg></button>`;
  sessionsEl.append(button);

  const tab: Tab = { root, button, name: launch?.name };
  tabs.push(tab);
  button.addEventListener("click", (e) => {
    if (!(e.target as HTMLElement).isContentEditable) selectTab(tab);
  });
  button.querySelector(".name")!.addEventListener("dblclick", () => renameTab(tab));
  button.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    showMenu(e, [{ label: t("renameAction"), run: () => renameTab(tab) }]);
  });
  button.querySelector("button")!.addEventListener("click", (e) => {
    e.stopPropagation();
    closeTab(tab);
  });
  button.addEventListener("auxclick", (e) => e.button === 1 && closeTab(tab));
  dragToReorder(button);

  const p = newPane(current?.focused, launch); // current ainda é a aba de onde ela foi aberta
  root.append(p.el);
  tab.focused = p;
  p.el.classList.add("focused");
  selectTab(tab);
}

const menu = document.createElement("div");
menu.className = "context-menu";
menu.hidden = true;
document.body.append(menu);
window.addEventListener("pointerdown", (e) => menu.contains(e.target as Node) || (menu.hidden = true), true);
window.addEventListener("blur", () => (menu.hidden = true));

function showMenu(e: MouseEvent, items: { label: string; run: () => void }[]) {
  menu.replaceChildren(
    ...items.map(({ label, run }) => {
      const b = document.createElement("button");
      b.textContent = label;
      b.onclick = () => {
        menu.hidden = true;
        run();
      };
      return b;
    }),
  );
  menu.style.left = `${e.clientX}px`;
  menu.style.top = `${e.clientY}px`;
  menu.hidden = false;
}

/** Edita o nome da sessão no lugar. Enter salva, Esc cancela, nome vazio volta ao título do terminal. */
function renameTab(tab: Tab) {
  const nameEl = tab.button.querySelector<HTMLElement>(".name")!;
  let cancelled = false;
  nameEl.contentEditable = "true";
  nameEl.focus();
  getSelection()?.selectAllChildren(nameEl);
  nameEl.onkeydown = (e) => {
    if (e.key === "Escape") cancelled = true;
    if (e.key === "Enter" || e.key === "Escape") {
      e.preventDefault();
      nameEl.blur();
    }
  };
  nameEl.onblur = () => {
    nameEl.contentEditable = "false";
    if (!cancelled) tab.name = nameEl.textContent?.trim() || undefined;
    updateTab(tab);
    tab.focused?.term.focus();
  };
}

/** Arrastar a aba na sidebar reordena. Pointer events (não HTML5 drag) porque o drag nativo é interceptado pelo Tauri no Linux. */
function dragToReorder(button: HTMLElement) {
  button.addEventListener("pointerdown", (e) => {
    const target = e.target as HTMLElement;
    if (e.button !== 0 || target.isContentEditable || target.closest("button")) return;
    const startY = e.clientY;
    const buttons = tabs.map((t) => t.button);
    const from = buttons.indexOf(button);
    const step = button.offsetHeight + 2; // 2 = gap do #sessions
    let dragging = false;
    let to = from;
    const move = (m: PointerEvent) => {
      const dy = m.clientY - startY;
      if (!dragging && Math.abs(dy) < 4) return;
      dragging = true;
      button.classList.add("dragging");
      to = Math.max(0, Math.min(buttons.length - 1, from + Math.round(dy / step)));
      button.style.transform = `translateY(${dy}px)`;
      buttons.forEach((el, k) => {
        if (el === button) return;
        const shift = k > from && k <= to ? -step : k < from && k >= to ? step : 0;
        el.style.transform = shift ? `translateY(${shift}px)` : "";
      });
    };
    const end = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      if (!dragging) return;
      // o click que fecha o arrasto não pode selecionar a aba
      window.addEventListener("click", (c) => c.stopPropagation(), { capture: true, once: true });
      button.classList.remove("dragging"); // volta a animar: a aba assenta no slot
      button.style.transform = `translateY(${(to - from) * step}px)`;
      setTimeout(() => commitOrder(buttons, from, to), 150);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
  });
}

/** Aplica a nova ordem no array e no DOM e zera os transforms sem animar. */
function commitOrder(buttons: HTMLElement[], from: number, to: number) {
  tabs.splice(to, 0, ...tabs.splice(from, 1));
  sessionsEl.classList.add("reordering");
  tabs.forEach((t) => sessionsEl.append(t.button));
  buttons.forEach((el) => (el.style.transform = ""));
  sessionsEl.offsetHeight; // força o reflow antes de religar a transição
  sessionsEl.classList.remove("reordering");
}

function selectTab(tab: Tab) {
  current?.root.classList.remove("active");
  current?.button.classList.remove("active");
  current = tab;
  tab.root.classList.add("active");
  tab.button.classList.add("active");
  tab.focused?.term.focus();
  updateTab(tab);
}

function closeTab(tab: Tab) {
  tab.root.querySelectorAll<HTMLElement>(".pane").forEach((el) => {
    panes.get(el)?.dispose();
    panes.delete(el);
  });
  const i = tabs.indexOf(tab);
  tabs.splice(i, 1);
  tab.root.remove();
  tab.button.remove();
  if (tabs.length === 0) return newTab(); // shortcut: sem aba nenhuma reabre uma; fechar a janela é pelo botão da janela
  if (current === tab) selectTab(tabs[Math.min(i, tabs.length - 1)]);
}

function split(p: Pane, dir: "row" | "column") {
  const box = document.createElement("div");
  box.className = `split ${dir}`;
  box.style.flexGrow = p.el.style.flexGrow;
  p.el.style.flexGrow = "";
  p.el.replaceWith(box);
  const n = newPane(p);
  box.append(p.el, divider(dir), n.el);
  n.term.focus();
  updateTab(tabOf(box));
}

function closePane(p: Pane) {
  if (!p.dispose()) return;
  panes.delete(p.el);
  const parent = p.el.parentElement!;
  if (parent.classList.contains("tab-root")) return closeTab(tabOf(parent));

  const sibling = [...parent.children].find((c) => c !== p.el && !c.classList.contains("divider")) as HTMLElement;
  sibling.style.flexGrow = parent.style.flexGrow;
  parent.replaceWith(sibling);
  const tab = tabOf(sibling);
  if (tab.focused === p) tab.focused = undefined;
  const next = panes.get(sibling) ?? panes.get(sibling.querySelector<HTMLElement>(".pane")!);
  next?.term.focus();
  updateTab(tab);
}

function divider(dir: "row" | "column"): HTMLElement {
  const d = document.createElement("div");
  d.className = "divider";
  const horizontal = dir === "row";
  d.addEventListener("pointerdown", (e) => {
    d.setPointerCapture(e.pointerId);
    const a = d.previousElementSibling as HTMLElement;
    const b = d.nextElementSibling as HTMLElement;
    const start = horizontal ? e.clientX : e.clientY;
    const sizeA = horizontal ? a.offsetWidth : a.offsetHeight;
    const total = sizeA + (horizontal ? b.offsetWidth : b.offsetHeight);
    // flex-grow proporcional ao tamanho em px: a razão entre os dois lados é o que importa
    d.onpointermove = (m) => {
      const pos = (horizontal ? m.clientX : m.clientY) - start;
      const newA = Math.min(Math.max(sizeA + pos, 40), total - 40);
      a.style.flexGrow = String(newA);
      b.style.flexGrow = String(total - newA);
    };
    d.onpointerup = () => {
      d.onpointermove = null;
      updateTab(tabOf(d));
    };
  });
  return d;
}

// largura só vale para esta janela: não vai para a config
const sidebar = document.getElementById("sidebar")!;
const sidebarDivider = document.getElementById("sidebar-divider")!;
sidebarDivider.addEventListener("pointerdown", (e) => {
  sidebarDivider.setPointerCapture(e.pointerId);
  const start = e.clientX;
  const width = sidebar.offsetWidth;
  sidebarDivider.onpointermove = (m) => {
    sidebar.style.width = `${Math.min(Math.max(width + m.clientX - start, 180), 480)}px`;
  };
  sidebarDivider.onpointerup = () => (sidebarDivider.onpointermove = null);
});

function focusDirection(dx: number, dy: number) {
  const from = current?.focused;
  if (!from) return;
  const r = from.el.getBoundingClientRect();
  let best: Pane | undefined;
  let bestDist = Infinity;
  current!.root.querySelectorAll<HTMLElement>(".pane").forEach((el) => {
    const q = el.getBoundingClientRect();
    const ox = q.left + q.width / 2 - (r.left + r.width / 2);
    const oy = q.top + q.height / 2 - (r.top + r.height / 2);
    const isInDirection = ox * dx + oy * dy > 0;
    const dist = Math.abs(ox) + Math.abs(oy);
    if (el === from.el || !isInDirection || dist >= bestDist) return;
    best = panes.get(el);
    bestDist = dist;
  });
  best?.term.focus();
}

function switchTab(step: number) {
  if (!current) return;
  const i = (tabs.indexOf(current) + step + tabs.length) % tabs.length;
  selectTab(tabs[i]);
}

const commands: Record<string, () => void> = {
  newTab: () => newTab(),
  closePane: () => current?.focused && closePane(current.focused),
  splitRight: () => current?.focused && split(current.focused, "row"),
  splitDown: () => current?.focused && split(current.focused, "column"),
  focusLeft: () => focusDirection(-1, 0),
  focusRight: () => focusDirection(1, 0),
  focusUp: () => focusDirection(0, -1),
  focusDown: () => focusDirection(0, 1),
  nextTab: () => switchTab(1),
  prevTab: () => switchTab(-1),
  copy: () => {
    const text = current?.focused?.term.getSelection();
    if (text) invoke("copy_text", { text }).catch((e) => console.error("tillus: não copiou", e));
  },
};

const keys = { ...defaultKeys, ...config.keybindings };
const commandByKey = new Map(Object.entries(keys).map(([cmd, key]) => [key, cmd]));

function keyString(e: KeyboardEvent): string {
  const key = e.key.length === 1 ? e.key.toUpperCase() : e.key;
  return [e.ctrlKey && "Ctrl", e.altKey && "Alt", e.shiftKey && "Shift", key].filter(Boolean).join("+");
}

// captura na janela, antes do xterm, para o atalho não chegar ao shell
window.addEventListener(
  "keydown",
  (e) => {
    const cmd = commandByKey.get(keyString(e));
    if (!cmd || !commands[cmd]) return;
    e.preventDefault();
    e.stopPropagation();
    commands[cmd]();
  },
  true,
);

document.getElementById("new-tab")!.addEventListener("click", () => newTab());
initHosts({ connect: (command, name) => newTab({ command, name }), showMenu });
// sem await: a lista de hosts não segura o primeiro terminal
showHosts(config.showHosts);
document.querySelectorAll<HTMLElement>("[data-cmd]").forEach((b) => b.addEventListener("click", () => commands[b.dataset.cmd!]()));
const win = getCurrentWindow();
const windowControls: Record<string, () => Promise<void>> = {
  minimize: () => win.minimize(),
  toggleMaximize: () => win.toggleMaximize(),
  close: () => win.close(),
};
document.querySelectorAll<HTMLElement>("[data-win]").forEach((b) => b.addEventListener("click", () => windowControls[b.dataset.win!]()));
// ---- configurações ----
const settings = document.getElementById("settings")!;
const settingsButton = document.getElementById("settings-button")!;
const fontSizeInput = document.getElementById("font-size") as HTMLInputElement;
const uiScaleInput = document.getElementById("ui-scale") as HTMLInputElement;
const opacityInput = document.getElementById("opacity") as HTMLInputElement;
const showHostsInput = document.getElementById("show-hosts") as HTMLInputElement;
const themeList = document.getElementById("theme-list")!;
getVersion().then((v) => (document.getElementById("version")!.textContent = `Tillus ${v}`));
const claudeInput = document.getElementById("claude-integration") as HTMLInputElement;
// sem await: o primeiro terminal não espera esta leitura
invoke<boolean>("claude_integration").then((on) => (claudeInput.checked = on));

function renderSettings() {
  fontSizeInput.value = String(config.fontSize);
  uiScaleInput.value = String(config.uiScale);
  opacityInput.value = String(config.opacity);
  showHostsInput.checked = config.showHosts;
  document.getElementById("font-size-value")!.textContent = `${config.fontSize}px`;
  document.getElementById("ui-scale-value")!.textContent = `${Math.round(config.uiScale * 100)}%`;
  document.getElementById("opacity-value")!.textContent = `${Math.round(config.opacity * 100)}%`;
  themeList.querySelectorAll("button").forEach((b) => b.classList.toggle("active", b.dataset.theme === config.theme));
}

function updateConfig(change: Partial<Config>) {
  Object.assign(config, change);
  applyAppearance();
  renderSettings();
  invoke("save_config", { config }).catch((e) => console.error("tillus: não salvou a config", e));
}

for (const [name, theme] of Object.entries(themes)) {
  const b = document.createElement("button");
  b.className = "theme-card";
  b.dataset.theme = name;
  b.style.setProperty("--card-bg", theme.bg);
  b.style.setProperty("--card-fg", theme.fg);
  const dots = [1, 2, 3, 4, 5].map((i) => `<i style="background:${theme.colors[i]}"></i>`).join("");
  b.innerHTML = `<span class="dots">${dots}</span><span>${name}</span>`;
  b.onclick = () => updateConfig({ theme: name });
  themeList.append(b);
}
fontSizeInput.oninput = () => updateConfig({ fontSize: Number(fontSizeInput.value) });
uiScaleInput.oninput = () => updateConfig({ uiScale: Number(uiScaleInput.value) });
opacityInput.oninput = () => updateConfig({ opacity: Number(opacityInput.value) });
showHostsInput.onchange = () => {
  updateConfig({ showHosts: showHostsInput.checked });
  showHosts(config.showHosts);
};
// a integração vive nos hooks do ~/.claude/settings.json, não na config do Tillus
claudeInput.onchange = async () => {
  try {
    await invoke("set_claude_integration", { enabled: claudeInput.checked });
  } catch (e) {
    console.error("tillus: não alterou os hooks do Claude", e);
    claudeInput.checked = !claudeInput.checked;
  }
  if (!claudeInput.checked) panes.forEach((p) => p.setClaudeState("off"));
};
settingsButton.onclick = () => {
  settings.hidden = !settings.hidden;
  renderSettings();
};
window.addEventListener(
  "pointerdown",
  (e) => settings.contains(e.target as Node) || settingsButton.contains(e.target as Node) || (settings.hidden = true),
  true,
);

// o xterm mede a célula ao abrir: a fonte precisa estar carregada antes
await document.fonts.load(`${config.fontSize}px "${config.fontFamily}"`);
newTab();
// sem await: a rede não segura o terminal. Com `-e`, reiniciar rodaria o comando de novo, então não oferece
if (!openedWithCommand) checkUpdate().catch((e) => console.error("tillus: não verificou atualização", e));
