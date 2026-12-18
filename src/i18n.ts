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
  showHosts: "SSH hosts in the sidebar",
  updateAvailable: "Tillus {n} is available. Update?",
  updateHint: "Enter or Y updates, N dismisses.",
  updateYes: "Update",
  updateNo: "Not now",
  updating: "Updating to {n}…",
  updateFailed: "Update failed",
  updateReady: "Tillus {n} installed",
  updateReopen: "Reopen Tillus to use the new version.",
  updated: "Updated to {n}",
  closeTerminal: "Close terminal (Ctrl+Shift+W)",
  splitRight: "Add terminal to the right (Ctrl+Alt+R)",
  splitDown: "Add terminal below (Ctrl+Alt+D)",
  minimize: "Minimize",
  maximize: "Maximize",
  close: "Close",
  hint: "Ctrl+Shift+T new session\nCtrl+Alt+R / D split\nCtrl+Shift+W close terminal",
  oneTerminal: "1 terminal",
  terminals: "{n} terminals",
  hosts: "Hosts",
  newHost: "New host",
  editHost: "Edit host",
  hostName: "Name",
  hostAddress: "Address",
  hostUser: "User",
  hostPort: "Port",
  hostKey: "Private key file",
  hostGroup: "Group",
  save: "Save",
  cancel: "Cancel",
  connect: "Connect",
  connectTo: "Connect to {n}",
  edit: "Edit",
  duplicate: "Duplicate",
  remove: "Remove",
  copyToTillus: "Copy to Tillus hosts",
  noHosts: "No hosts yet. Use + to add one.",
  hostsInvalid: "hosts.json is invalid: fix it to see your hosts.",
  invalidHost: "Address can't be empty, have spaces or start with \"-\".",
  invalidUser: "User can't have spaces or \"@\", or start with \"-\".",
  invalidPort: "Port must be a number from 1 to 65535.",
  connectionEnded: "[connection closed: Enter reconnects, any other key closes]",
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
  showHosts: "Hosts SSH na barra lateral",
  updateAvailable: "Tillus {n} disponível. Atualizar?",
  updateHint: "Enter ou Y atualiza, N dispensa.",
  updateYes: "Atualizar",
  updateNo: "Agora não",
  updating: "Atualizando para {n}…",
  updateFailed: "A atualização falhou",
  updateReady: "Tillus {n} instalado",
  updateReopen: "Reabra o Tillus para usar a versão nova.",
  updated: "Atualizado para {n}",
  closeTerminal: "Fechar terminal (Ctrl+Shift+W)",
  splitRight: "Adicionar terminal à direita (Ctrl+Alt+R)",
  splitDown: "Adicionar terminal abaixo (Ctrl+Alt+D)",
  minimize: "Minimizar",
  maximize: "Maximizar",
  close: "Fechar",
  hint: "Ctrl+Shift+T nova sessão\nCtrl+Alt+R / D dividir\nCtrl+Shift+W fechar terminal",
  oneTerminal: "1 terminal",
  terminals: "{n} terminais",
  hosts: "Hosts",
  newHost: "Novo host",
  editHost: "Editar host",
  hostName: "Nome",
  hostAddress: "Endereço",
  hostUser: "Usuário",
  hostPort: "Porta",
  hostKey: "Arquivo da chave privada",
  hostGroup: "Grupo",
  save: "Salvar",
  cancel: "Cancelar",
  connect: "Conectar",
  connectTo: "Conectar em {n}",
  edit: "Editar",
  duplicate: "Duplicar",
  remove: "Remover",
  copyToTillus: "Copiar para os hosts do Tillus",
  noHosts: "Nenhum host ainda. Use + para adicionar.",
  hostsInvalid: "hosts.json inválido: corrija para ver seus hosts.",
  invalidHost: "O endereço não pode ser vazio, ter espaços ou começar com \"-\".",
  invalidUser: "O usuário não pode ter espaços, \"@\" ou começar com \"-\".",
  invalidPort: "A porta deve ser um número de 1 a 65535.",
  connectionEnded: "[conexão encerrada: Enter reconecta, outra tecla fecha]",
};

export type Key = keyof typeof en;

let strings = en;

/** Recebe o idioma do sistema (ex.: "pt_BR.UTF-8"); qualquer coisa que não seja português fica em inglês. */
export function setLanguage(lang: string) {
  strings = lang.toLowerCase().startsWith("pt") ? pt : en;
}

export function t(key: Key, n?: number | string): string {
  return strings[key].replace("{n}", String(n));
}

/** Traduz o HTML estático: data-i18n vira texto, data-i18n-title vira tooltip, data-i18n-label vira aria-label. */
export function translatePage() {
  document.documentElement.lang = strings === pt ? "pt-BR" : "en";
  document.querySelectorAll<HTMLElement>("[data-i18n]").forEach((el) => (el.textContent = t(el.dataset.i18n as Key)));
  document.querySelectorAll<HTMLElement>("[data-i18n-title]").forEach((el) => (el.title = t(el.dataset.i18nTitle as Key)));
  document.querySelectorAll<HTMLElement>("[data-i18n-label]").forEach((el) => el.setAttribute("aria-label", t(el.dataset.i18nLabel as Key)));
}
