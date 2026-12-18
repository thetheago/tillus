import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { Terminal, type ITheme } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { WebLinksAddon } from "@xterm/addon-web-links";
import { t } from "./i18n";

export type PaneOptions = {
  fontFamily: string;
  fontSize: number;
  theme: ITheme;
  shell: string | null;
  command: string[] | null;
  cwdFrom?: number;
  /** Saída com erro não fecha o painel (ssh que não conectou ou caiu): a mensagem fica legível e Enter reconecta. */
  keepOnError?: boolean;
};

export type PaneActions = {
  close(p: Pane): void;
  focus(p: Pane): void;
  claudeChanged(p: Pane): void;
};

let nextId = 1;

export class Pane {
  el = document.createElement("div");
  term: Terminal;
  title = "Terminal";
  readonly id = nextId++;
  private fit = new FitAddon();
  private unlisten: UnlistenFn[] = [];
  private resizeObserver: ResizeObserver;
  private closed = false;
  /** Processo terminou com erro e o painel ficou aberto esperando Enter (reconecta) ou outra tecla (fecha). */
  private ended = false;
  private actions: PaneActions;
  private opts: PaneOptions;

  constructor(opts: PaneOptions, actions: PaneActions) {
    this.actions = actions;
    this.opts = opts;
    this.el.className = "pane";
    this.el.innerHTML = `
      <div class="pane-title">
        <span>Terminal</span>
        <button title="${t("closeTerminal")}">
          <svg viewBox="0 0 16 16"><path d="M4 4l8 8M12 4l-8 8"/></svg>
        </button>
      </div>
      <div class="term-host"></div>`;
    const label = this.el.querySelector(".pane-title span")!;
    this.el.querySelector(".pane-title button")!.addEventListener("click", () => actions.close(this));
    this.el.querySelector(".pane-title")!.addEventListener("mousedown", (e) => {
      e.preventDefault(); // não deixa o clique tirar o foco do terminal
      this.term.focus();
    });

    this.term = new Terminal({
      fontFamily: `${opts.fontFamily}, monospace`,
      fontSize: opts.fontSize,
      theme: opts.theme,
      allowTransparency: true,
      cursorBlink: true,
      scrollback: 10000,
      // links OSC 8 (ex.: os do Claude Code): o padrão do xterm usa confirm/window.open, bloqueados no WebView
      linkHandler: { activate: (_, url) => openUrl(url) },
    });
    this.term.loadAddon(this.fit);
    this.term.loadAddon(new WebLinksAddon((_, url) => openUrl(url)));
    // status do Claude, mandado pelos hooks que a integração instala (ver CLAUDE_HOOKS no Rust)
    this.term.parser.registerOscHandler(7766, (state) => {
      this.setClaudeState(state);
      return true;
    });
    const host = this.el.querySelector<HTMLElement>(".term-host")!;
    this.term.open(host);
    // no WebKitGTK o acento chega como keydown 229 sem composição: o xterm reenviava todo o texto acumulado no textarea
    host.addEventListener("keydown", (e) => e.keyCode === 229 && !e.isComposing && (this.term.textarea!.value = ""), true);
    this.term.textarea?.addEventListener("focus", () => actions.focus(this));
    this.term.onTitleChange((title) => {
      this.title = title || "Terminal";
      label.textContent = this.title;
    });
    this.term.onData((data) => {
      if (!this.ended) invoke("pty_write", { id: this.id, data });
      else if (data === "\r") this.restart();
      else actions.close(this);
    });
    this.term.onResize(({ cols, rows }) => invoke("pty_resize", { id: this.id, cols, rows }));

    this.resizeObserver = new ResizeObserver(() => this.refit());
    this.resizeObserver.observe(host);

    this.start();
  }

  private async start() {
    this.unlisten.push(await listen<string>(`pty-data-${this.id}`, (e) => this.term.write(e.payload)));
    // payload: código de saída (null se não deu para saber)
    this.unlisten.push(await listen<number | null>(`pty-exit-${this.id}`, (e) => this.exited(e.payload)));
    this.fit.fit();
    await this.spawn(this.opts.cwdFrom);
  }

  private spawn(cwdFrom?: number) {
    const { shell, command } = this.opts;
    return invoke("pty_spawn", { id: this.id, cols: this.term.cols, rows: this.term.rows, shell, command, cwdFrom });
  }

  private exited(code: number | null) {
    if (this.closed) return;
    if (!this.opts.keepOnError || code === 0) return this.actions.close(this);
    this.ended = true;
    this.term.write(`\r\n\x1b[2m${t("connectionEnded")}\x1b[0m\r\n`);
  }

  /** Mesmo id: os listeners de dados e de saída continuam valendo para o processo novo. */
  private restart() {
    this.ended = false;
    this.term.write("\r\n");
    this.spawn().catch((e) => {
      this.term.write(`\x1b[31m${e}\x1b[0m\r\n`);
      this.exited(null);
    });
  }

  setClaudeState(state: string) {
    if (state === "off") delete this.el.dataset.claude;
    else this.el.dataset.claude = state;
    this.actions.claudeChanged(this);
  }

  // aba escondida tem tamanho 0: só recalcula quando visível
  refit() {
    if (this.el.offsetParent) this.fit.fit();
  }

  /** Retorna false se já estava fechado (o exit do shell chega depois do kill). */
  dispose(): boolean {
    if (this.closed) return false;
    this.closed = true;
    this.unlisten.forEach((u) => u());
    this.resizeObserver.disconnect();
    this.term.dispose();
    invoke("pty_kill", { id: this.id });
    return true;
  }
}

function openUrl(url: string) {
  invoke("open_url", { url }).catch(console.error);
}
