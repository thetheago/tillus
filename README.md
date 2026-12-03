# Tillus

**The Linux terminal for running several Claude Code agents at once.**

![Three Claude Code agents in Tillus: one working, one done, one asking for permission](docs/demo.gif)

When you have three or four [Claude Code](https://claude.com/claude-code) sessions open, the hard part isn't the code. It's knowing which one is waiting on you. One finished ten minutes ago, another has been stuck on a permission prompt since you went for coffee, and you only find out by clicking through every tab.

Tillus shows you. Every terminal running Claude Code gets a color, and that color follows the session all the way to the sidebar:

| | State | When |
| --- | --- | --- |
| 🟡 | **Working** | Claude is thinking or running tools. The bar pulses. |
| 🟢 | **Your turn** | Claude is done and waiting for your next message. |
| 🔴 | **Needs you** | Claude stopped to ask permission before proceeding. |

## Where the status shows up

- **On the edge of the terminal.** A colored bar on the left side of each split, so you can see at a glance which split needs you.
- **On the session in the sidebar.** A dot shows the most urgent state among that session's terminals: red beats green, and green beats yellow. You can spot a stuck agent from inside another session.
- **On the session thumbnail.** The sidebar already draws each session's split layout. Each cell of that thumbnail takes its terminal's color, so you know *which* split to open before you switch.

## Turn it on

Open settings (the gear) and check **Claude status in terminals**. That's it. You keep starting `claude` the way you always do.

Behind the scenes, Tillus adds a few hooks to `~/.claude/settings.json` (`UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `Notification`, `Stop` and `SessionEnd`). Each hook writes the state as an escape sequence straight to the terminal where Claude is running (`$TILLUS_TTY`), so it reaches the right split and no other. Outside Tillus that variable doesn't exist and the hooks do nothing, so the same `settings.json` keeps working in any other terminal.

Turning the option off removes only Tillus's hooks. The rest of the file, your own hooks included, stays as it was.

## And it's a good terminal, too

Tillus has the split layout of [Tilix](https://github.com/gnunn1/tilix) and the look of [Tabby](https://github.com/Eugeny/tabby).

- **Splits.** Split right or down, drag the 1px divider to resize, and move focus with `Alt+Arrows`. New splits and sessions open in the focused terminal's directory.
- **Sessions in a sidebar**, each with a thumbnail of its layout. Double-click to rename. Drag the sidebar's edge to resize it.
- **Five themes** (tillus, tokyo-night, dracula, catppuccin, nord), plus font size and opacity, all changing live.
- **Clickable links** that open in your browser, and `Ctrl+Shift+C` to copy.
- **Lightweight.** Built with [Tauri](https://tauri.app) and [xterm.js](https://xtermjs.org). The package is about 4 MB, uses the system WebKitGTK, and opens in about a second.
- **Part of the desktop.** It registers as `x-terminal-emulator`, accepts `-e command`, adds *Open in Tillus* to the right-click menu in Nautilus, and follows the system language (English or Portuguese).

## Install

Download the `.deb` (or build it yourself, below) and install it:

```sh
sudo apt install ./out/Tillus_*.deb
```

To make it your default terminal:

```sh
sudo update-alternatives --config x-terminal-emulator
```

On GNOME, `Ctrl+Alt+T` doesn't use that alternative. It launches whatever is set in gsettings, so point it at Tillus too:

```sh
gsettings set org.gnome.desktop.default-applications.terminal exec 'tillus'
```

## Shortcuts

| Action                  | Shortcut         |
| ----------------------- | ---------------- |
| New session             | `Ctrl+Shift+T`   |
| Split right             | `Ctrl+Alt+R`     |
| Split down              | `Ctrl+Alt+D`     |
| Close focused terminal  | `Ctrl+Shift+W`   |
| Copy selection          | `Ctrl+Shift+C`   |
| Move focus              | `Alt+Arrows`     |
| Next / previous session | `Ctrl+PgDn/PgUp` |

Some GNOME setups use `Ctrl+Alt+D` to show the desktop. If that happens to you, remap `splitDown` in the config.

## Configuration

Settings are saved to `~/.config/tillus/config.json`. Every field is optional:

```json
{
  "theme": "tillus",
  "fontFamily": "JetBrains Mono",
  "fontSize": 13,
  "opacity": 0.92,
  "padding": 6,
  "shell": null,
  "keybindings": { "splitDown": "Ctrl+Shift+D" }
}
```

`shell` defaults to `$SHELL`. `keybindings` overrides any shortcut above by its action name: `newTab`, `splitRight`, `splitDown`, `closePane`, `focusLeft`, `focusRight`, `focusUp`, `focusDown`, `nextTab`, `prevTab` or `copy`.

## Build

Everything builds inside Docker, so you only need Docker and `make`:

```sh
make deb
```

This produces `out/Tillus_<version>_amd64.deb` and runs the Rust tests along the way.

To work on the frontend alone (TypeScript + Vite), run `npm install`, then `npm run build`.

## Project layout

```
src/              frontend: sessions, splits, settings, themes, i18n
src-tauri/src/    Rust backend: PTY sessions, config file, Claude hooks
src-tauri/deb/    install/remove scripts for the .deb, Nautilus extension
docs/demo/        README GIF: script that puts Claude in each state, and the recorder
design/           icon and art direction
Dockerfile        build image (Ubuntu 24.04 + Rust + Node) that outputs the .deb
```
