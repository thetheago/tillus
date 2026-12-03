# Tillus

A lightweight Linux terminal that takes the split layout of [Tilix](https://github.com/gnunn1/tilix) and the look of [Tabby](https://github.com/Eugeny/tabby).

![Tillus with three split terminals](docs/screenshot.png)

## Features

- **Splits.** Split right or down from the toolbar buttons or with the shortcuts below. Drag the 1px divider to resize. Each split terminal has its own title bar with a close button.
- **Sessions.** Sessions sit in a sidebar, each with a small thumbnail of its split layout. Double-click a session, or right-click it, to rename it.
- **Settings.** Change font size, opacity and theme live from the gear button. There are five themes: tillus, tokyo-night, dracula, catppuccin and nord.
- **Claude status.** Turn on *Claude status in terminals* in settings and each terminal running [Claude Code](https://claude.com/claude-code) shows a bar on its left edge: yellow while it works, green when it's your turn, red when it asks for permission. It works by adding hooks to `~/.claude/settings.json`; turning it off removes them and leaves your own hooks alone.
- **Links.** Click a URL in the terminal to open it in your browser.
- **Lightweight.** Built with [Tauri](https://tauri.app) and [xterm.js](https://xtermjs.org). The package is about 3 MB and uses the system WebKitGTK.
- **Speaks your language.** The interface follows the system UI language: English, or Portuguese when the system is set to `pt`.
- **Plays well with the system.** It registers itself as an `x-terminal-emulator` alternative and accepts `-e command`.

## Install

Grab the `.deb` (or build it yourself, below) and install it:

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
src-tauri/src/    Rust backend: PTY sessions and config file
src-tauri/deb/    install/remove scripts for the .deb
Dockerfile        build image (Ubuntu 24.04 + Rust + Node) that outputs the .deb
```
