const en = {
  sessions: "Sessions",
  newSession: "New session (Ctrl+Shift+T)",
  closeSession: "Close session",
  rename: "Double-click to rename",
  renameAction: "Rename",
  settings: "Settings",
  fontSize: "Font size",
  uiScale: "Interface size",
  opacity: "Opacity",
  theme: "Theme",
  claudeIntegration: "Claude status in terminals",
  closeTerminal: "Close terminal (Ctrl+Shift+W)",
  splitRight: "Add terminal to the right (Ctrl+Alt+R)",
  splitDown: "Add terminal below (Ctrl+Alt+D)",
  minimize: "Minimize",
  maximize: "Maximize",
  close: "Close",
  hint: "Ctrl+Shift+T new session\nCtrl+Alt+R / D split\nCtrl+Shift+W close terminal",
  oneTerminal: "1 terminal",
  terminals: "{n} terminals",
};

const pt: typeof en = {
  sessions: "Sessões",
  newSession: "Nova sessão (Ctrl+Shift+T)",
  closeSession: "Fechar sessão",
  rename: "Clique duas vezes para renomear",
  renameAction: "Renomear",
  settings: "Configurações",
  fontSize: "Tamanho da fonte",
  uiScale: "Tamanho da interface",
  opacity: "Opacidade",
  theme: "Tema",
  claudeIntegration: "Status do Claude nos terminais",
  closeTerminal: "Fechar terminal (Ctrl+Shift+W)",
  splitRight: "Adicionar terminal à direita (Ctrl+Alt+R)",
  splitDown: "Adicionar terminal abaixo (Ctrl+Alt+D)",
  minimize: "Minimizar",
  maximize: "Maximizar",
  close: "Fechar",
  hint: "Ctrl+Shift+T nova sessão\nCtrl+Alt+R / D dividir\nCtrl+Shift+W fechar terminal",
  oneTerminal: "1 terminal",
  terminals: "{n} terminais",
};

export type Key = keyof typeof en;

let strings = en;

/** Recebe o idioma do sistema (ex.: "pt_BR.UTF-8"); qualquer coisa que não seja português fica em inglês. */
export function setLanguage(lang: string) {
  strings = lang.toLowerCase().startsWith("pt") ? pt : en;
}

export function t(key: Key, n?: number): string {
  return strings[key].replace("{n}", String(n));
}

/** Traduz o HTML estático: data-i18n vira texto, data-i18n-title vira tooltip, data-i18n-label vira aria-label. */
export function translatePage() {
  document.documentElement.lang = strings === pt ? "pt-BR" : "en";
  document.querySelectorAll<HTMLElement>("[data-i18n]").forEach((el) => (el.textContent = t(el.dataset.i18n as Key)));
  document.querySelectorAll<HTMLElement>("[data-i18n-title]").forEach((el) => (el.title = t(el.dataset.i18nTitle as Key)));
  document.querySelectorAll<HTMLElement>("[data-i18n-label]").forEach((el) => el.setAttribute("aria-label", t(el.dataset.i18nLabel as Key)));
}
