<p align="center">
  <img src="../design/icon.svg" width="120" alt="Tillus logo">
</p>

<h1 align="center">Tillus</h1>

<p align="center"><b>A lightweight, good-looking Linux terminal with splits, that shows what your Claude Code agents are doing.</b></p>

<p align="center">Inspired by <a href="https://github.com/gnunn1/tilix">Tilix</a> and <a href="https://termius.com">Termius</a>.</p>

<p align="center">🇧🇷 Also available in <a href="../README.md">Portuguese</a>.</p>

![Three Claude Code agents in Tillus: one working, one done, one asking for permission](../docs/demo.gif)

## Why Tillus

**Lightweight.** Like any good pre-AI dev, I liked customizing my Ubuntu, my terminal, zsh with syntax highlighting, and so on. I tried a few custom terminals along the way, and what bothered me was that they all felt heavy. I don't mean memory so much as the experience: they had so many features that they took a while to open, or a while to get everything started. So the whole point of Tillus is to be light and fast, without a lot of extras. Under the hood it's [Tauri](https://tauri.app) and [xterm.js](https://xtermjs.org) on the system WebKitGTK: a package of about 4 MB that opens in about a second.

**Good-looking.** Same idea: I wanted it to feel nice to use. The look is inspired by [Termius](https://termius.com), which is really pretty. There are five themes (tillus, tokyo-night, dracula, catppuccin, nord), plus font size and opacity, all changing live.

**Splits.** I always liked the way [Tilix](https://github.com/gnunn1/tilix) does splits. In other terminals you have to run a command, or right-click and pick something from a menu. Here it's simple: click and you're done. Drag the 1px divider to resize it and move focus with `Alt+Arrows`. Sessions sit in a sidebar, each with a thumbnail of its layout.

**Claude Code status.** This one wasn't in the original plan, but it helps a lot. Every terminal running [Claude Code](https://claude.com/claude-code) shows whether the agent is working, done, or waiting for you.

## Claude Code status

With three or four agents open at once, the hard part is knowing which one is waiting on you. Tillus gives each terminal a color, and that color follows the session all the way to the sidebar:

| | State | When |
| --- | --- | --- |
| 🟡 | **Working** | Claude is thinking or running tools. The bar pulses. |
| 🟢 | **Your turn** | Claude is done and waiting for your next message. |
| 🔴 | **Needs you** | Claude stopped to ask permission before proceeding. |

The color shows up in three places:

- **On the edge of the terminal.** A bar on the left side of the split.
- **On the session in the sidebar.** A dot shows the most urgent state in that session (red, then green, then yellow), so you can spot a stuck agent from inside another session.
- **On the session thumbnail.** Each cell takes its terminal's color, so you know *which* split needs you.

To turn it on, open settings (the gear) and check **Claude status in terminals**. You keep starting `claude` the way you always do. Behind the scenes, Tillus adds a few hooks to `~/.claude/settings.json`, and each hook writes the state straight to the terminal where Claude is running (`$TILLUS_TTY`). Outside Tillus those hooks do nothing. Turning the option off removes only Tillus's hooks and leaves your own alone.

The idea came from [semaphore](https://github.com/lucianodiisouza/semaphore), by [primodev](https://github.com/lucianodiisouza), a floating traffic light on the desktop that uses the agents' hooks to show when each one is idle, thinking, or writing. Tillus brings that idea into the terminal itself.

## More

- New splits and sessions open in the focused terminal's directory.
- Double-click a session to rename it, and drag the sidebar's edge to resize it.
- Click links to open them in your browser, and copy with `Ctrl+Shift+C`.
- It registers as `x-terminal-emulator`, accepts `-e command`, and adds *Open in Tillus* to the right-click menu in Nautilus.
- The interface follows the system language: English, or Portuguese when the system is set to `pt`.

## Install

Download the `.deb` from [Releases](https://github.com/thetheago/tillus/releases/latest) (or build it yourself, below) and install it:

```sh
sudo apt install ./out/Tillus_*.deb
```

On startup, Tillus checks for a new release and offers to update: Enter or Y updates, N dismisses. No password needed: the new version lives in `~/.local/share/tillus`.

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
  "showHosts": false,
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

## Releasing

On an up-to-date `main`, `npm version` bumps the version, commits, and creates the tag. Pushing the tag makes CI build, sign, and publish the `.deb`, with the `feat:` and `fix:` commits as the changelog:

```sh
npm version minor   # or patch
git push --follow-tags
```

The signing key lives in the `TAURI_SIGNING_PRIVATE_KEY` repository secret.

## Project layout

```
src/              frontend: sessions, splits, settings, themes, i18n
src-tauri/src/    Rust backend: PTY sessions, config file, Claude hooks
src-tauri/deb/    install/remove scripts for the .deb, Nautilus extension
docs/demo/        README GIF: script that puts Claude in each state, and the recorder
design/           icon and art direction
readme/           this README in English
Dockerfile        build image (Ubuntu 24.04 + Rust + Node) that outputs the .deb
```

## License

[MIT](../LICENSE). The code is open source: use it, change it, and redistribute it freely, including in commercial projects.

AI-generated contributions are welcome, and you can use this code with AI tools, including to generate new code. Much of Tillus was written that way, with [Claude Code](https://claude.com/claude-code).
