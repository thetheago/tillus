import { invoke } from "@tauri-apps/api/core";
import { t } from "./i18n";

/** Mesmo formato do `Host` no Rust (hosts.json). */
export type Host = { name: string; host: string; user?: string; port?: number; identityFile?: string; group?: string };

type MenuItem = { label: string; run: () => void };
export type HostsDeps = {
  connect(command: string[], name: string): void;
  showMenu(e: MouseEvent, items: MenuItem[]): void;
};

/** Grupo onde aparecem os hosts lidos do ~/.ssh/config (só leitura). */
const SSH_CONFIG_GROUP = "~/.ssh/config";
const COLLAPSED_KEY = "tillus.collapsedHostGroups";

const section = document.getElementById("hosts-section")!;
const listEl = document.getElementById("hosts")!;
const form = document.getElementById("host-form") as HTMLFormElement;
const formTitle = document.getElementById("host-form-title")!;
const formError = form.querySelector<HTMLElement>(".form-error")!;
const groupOptions = document.getElementById("host-groups")!;
const newHostButton = document.getElementById("new-host")!;

let deps: HostsDeps;
let saved: Host[] = [];
let sshConfig: string[] = [];
/** hosts.json existe mas não abriu: não salva por cima para não apagar o que o usuário tem. */
let loadError: string | undefined;
/** Índice do host em edição; undefined = host novo. */
let editing: number | undefined;
const collapsed = new Set<string>(readCollapsed());

function readCollapsed(): string[] {
  try {
    return JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? "[]");
  } catch {
    return [];
  }
}

export function initHosts(d: HostsDeps) {
  deps = d;
  newHostButton.addEventListener("click", () => openForm());
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    submitForm();
  });
  form.querySelector("[data-action=cancel]")!.addEventListener("click", closeForm);
  form.addEventListener("keydown", (e) => e.key === "Escape" && closeForm());
  window.addEventListener("pointerdown", (e) => form.contains(e.target as Node) || newHostButton.contains(e.target as Node) || closeForm(), true);
}

/** Só lê o hosts.json e o ~/.ssh/config quando a seção está ligada nas configurações. */
export async function showHosts(on: boolean) {
  section.hidden = !on;
  if (!on) return;
  loadError = undefined;
  const [hosts, aliases] = await Promise.all([
    invoke<Host[]>("load_hosts").catch((e) => {
      loadError = String(e);
      console.error("tillus: não leu os hosts", e);
      return [];
    }),
    invoke<string[]>("ssh_config_hosts").catch(() => []),
  ]);
  saved = hosts;
  sshConfig = aliases;
  render();
}

function persist() {
  render();
  invoke("save_hosts", { hosts: saved }).catch((e) => console.error("tillus: não salvou os hosts", e));
}

async function connect(host: Host) {
  try {
    deps.connect(await invoke<string[]>("ssh_command", { host }), host.name);
  } catch (e) {
    console.error("tillus: host inválido", e);
  }
}

function render() {
  const groups = new Map<string, { host: Host; index?: number }[]>();
  const add = (group: string, entry: { host: Host; index?: number }) => groups.set(group, [...(groups.get(group) ?? []), entry]);
  saved.forEach((host, index) => add(host.group?.trim() ?? "", { host, index }));
  sshConfig.forEach((alias) => add(SSH_CONFIG_GROUP, { host: { name: alias, host: alias } }));

  // sem grupo primeiro, depois em ordem alfabética, e o ~/.ssh/config por último
  const order = (g: string) => (g === "" ? 0 : g === SSH_CONFIG_GROUP ? 2 : 1);
  const names = [...groups.keys()].sort((a, b) => order(a) - order(b) || a.localeCompare(b));

  const children: HTMLElement[] = [];
  if (loadError) children.push(note(t("hostsInvalid"), loadError));
  else if (names.length === 0) children.push(note(t("noHosts")));
  for (const name of names) {
    const entries = groups.get(name)!.sort((a, b) => a.host.name.localeCompare(b.host.name));
    if (name) children.push(groupHeader(name, entries.length));
    if (!name || !collapsed.has(name)) children.push(...entries.map(({ host, index }) => hostItem(host, index)));
  }
  listEl.replaceChildren(...children);
  newHostButton.hidden = !!loadError;

  const groupNames = new Set(saved.map((h) => h.group?.trim()).filter(Boolean) as string[]);
  groupOptions.replaceChildren(...[...groupNames].sort().map((g) => Object.assign(document.createElement("option"), { value: g })));
}

function note(text: string, title?: string): HTMLElement {
  const p = document.createElement("p");
  p.className = "hosts-note";
  p.textContent = text;
  if (title) p.title = title;
  return p;
}

function groupHeader(name: string, count: number): HTMLElement {
  const b = document.createElement("button");
  b.className = "host-group";
  b.setAttribute("aria-expanded", String(!collapsed.has(name)));
  b.innerHTML = `<svg viewBox="0 0 16 16"><path d="M6 4l4 4-4 4"/></svg><span></span><small></small>`;
  b.querySelector("span")!.textContent = name;
  b.querySelector("small")!.textContent = String(count);
  b.onclick = () => {
    if (!collapsed.delete(name)) collapsed.add(name);
    localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...collapsed]));
    render();
  };
  return b;
}

function address(h: Host): string {
  return `${h.user ? `${h.user}@` : ""}${h.host}${h.port ? `:${h.port}` : ""}`;
}

/** `index`: posição em `saved`; sem ele o host veio do ~/.ssh/config e não é editável aqui. */
function hostItem(host: Host, index?: number): HTMLElement {
  const el = document.createElement("div");
  el.className = "host";
  el.title = t("connectTo", address(host));
  el.innerHTML = `
    <svg viewBox="0 0 16 16"><rect x="2.5" y="2.5" width="11" height="4.5" rx="1.2"/><rect x="2.5" y="9" width="11" height="4.5" rx="1.2"/><path d="M5 4.75h.01M5 11.25h.01"/></svg>
    <div class="meta"><span class="name"></span><small></small></div>`;
  el.querySelector(".name")!.textContent = host.name;
  el.querySelector("small")!.textContent = index === undefined ? "ssh config" : address(host);
  el.onclick = () => connect(host);
  el.oncontextmenu = (e) => {
    e.preventDefault();
    const items: MenuItem[] = [{ label: t("connect"), run: () => connect(host) }];
    if (index !== undefined && !loadError) {
      items.push({ label: t("edit"), run: () => openForm(index) });
      items.push({ label: t("duplicate"), run: () => openForm(index, true) });
      items.push({ label: t("remove"), run: () => (saved.splice(index, 1), persist()) });
    } else if (index === undefined && !loadError) {
      // copia para o Tillus: aí dá para pôr grupo, porta, chave
      items.push({ label: t("copyToTillus"), run: () => openForm(undefined, false, host) });
    }
    deps.showMenu(e, items);
  };
  return el;
}

const field = (name: string) => form.elements.namedItem(name) as HTMLInputElement;

/** `copy`: abre os dados de `index` como host novo. `seed`: dados iniciais de um host novo. */
function openForm(index?: number, copy = false, seed?: Host) {
  const h = index !== undefined ? saved[index] : seed;
  editing = copy ? undefined : index;
  formTitle.textContent = editing !== undefined ? t("editHost") : t("newHost");
  for (const name of ["name", "host", "user", "identityFile", "group"] as const) field(name).value = h?.[name] ?? "";
  field("port").value = h?.port ? String(h.port) : "";
  if (copy) field("name").value = `${h!.name} (2)`;
  formError.hidden = true;
  form.hidden = false;
  field(h ? "name" : "host").focus();
}

function closeForm() {
  form.hidden = true;
}

/** Mesmas regras do Rust (`valid_ssh_arg`): o ssh nunca pode receber algo que vire opção. */
const validArg = (s: string) => s !== "" && !s.startsWith("-") && !/[\s\p{Cc}]/u.test(s);

function submitForm() {
  const value = (name: string) => field(name).value.trim();
  const host = value("host");
  const user = value("user");
  const port = value("port");
  const error = !validArg(host)
    ? t("invalidHost")
    : user && (!validArg(user) || user.includes("@"))
      ? t("invalidUser")
      : port && !(/^\d+$/.test(port) && +port >= 1 && +port <= 65535)
        ? t("invalidPort")
        : undefined;
  if (error) {
    formError.textContent = error;
    formError.hidden = false;
    return;
  }
  const entry: Host = { name: value("name") || host, host };
  if (user) entry.user = user;
  if (port) entry.port = Number(port);
  if (value("identityFile")) entry.identityFile = value("identityFile");
  if (value("group")) entry.group = value("group");
  if (editing !== undefined) saved[editing] = entry;
  else saved.push(entry);
  closeForm();
  persist();
}
