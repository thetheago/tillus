---
name: claude-no-tillus
description: Run Claude Code inside Tillus for any purpose other than real development work: testing the status integration (hooks, colors, sidebar dot), reproducing a bug, generating samples, screenshots, or the README GIF. Use whenever you need to start `claude` in a Tillus terminal.
---

# Claude Code inside Tillus

## Rule: always the cheapest model

Every `claude` run for testing, samples, or demos uses **`--model haiku`**. Never Opus or Sonnet: what matters is the state (working / done / asking for permission), not the quality of the answer. Prompts stay short, and files go in a scratch directory (`$TMPDIR/tillus-demo`), never in the repo.

## Putting Claude in a known state

`docs/demo/agent.sh <state>` opens haiku with a fixed prompt and `--permission-mode default`:

| State | Color | What it does |
| --- | --- | --- |
| `working` | yellow | Reads 12 files one at a time; takes a while |
| `done` | green | Answers a haiku and hands back the turn |
| `ask` | red | Asks permission to write `todo.txt` |

For a new state or scenario, add a `case` to the script instead of running `claude` with a loose prompt, so it stays repeatable.

## Common scenarios

- **Testing the integration after changing the hooks or the CSS:** install the build (`sudo apt install ./out/Tillus_*.deb`), open a **new** window (the windows already open keep running the old version), turn on *Claude status in terminals*, and run the three states in splits. Check the bar on the terminal, the dot in the sidebar (red > green > yellow), and the thumbnail cells.
- **Turning it off:** unchecking the option has to clear the colors and remove only the Tillus hooks from `~/.claude/settings.json` (the ones whose command contains `TILLUS_TTY`).
- **Screenshot:** the same scene as the GIF below, one frame (Print Screen → window).

Claude can't open splits, type in another window, or record the screen (Wayland, no ydotool/ffmpeg on the host): ask the user to set up the scene and say exactly which commands to run in each split.

# README GIF (`docs/demo.gif`)

The GIF shows the main point of the README: several agents side by side, each in one color.

## 1. Set up the scene (the user does this, because Claude can't open splits or record a Wayland screen)

Ask the user to:

1. Install the current build (`sudo apt install ./out/Tillus_*.deb`) and turn on *Claude status in terminals* in settings.
2. Open a Tillus window at roughly 1280×720, with the `tillus` theme.
3. Session 1: three terminals (`Ctrl+Alt+R`, then `Ctrl+Alt+D` on the right one). Run in each one:
   - `docs/demo/agent.sh working` (yellow, takes a while)
   - `docs/demo/agent.sh done` (green within a few seconds)
   - `docs/demo/agent.sh ask` (red: stops at the permission to write `todo.txt`)
4. Session 2 (`Ctrl+Shift+T`): another `docs/demo/agent.sh ask`, so the red dot shows in the sidebar while session 1 is focused.
5. Record with the GNOME recorder (`Ctrl+Shift+Alt+R`, or Print Screen → video mode → just the window), for about 15 s:
   start the three agents → wait for green and red → switch to session 2 and back → approve the permission in the red split (it turns yellow, then green).
6. The video lands in `~/Videos/Screencasts/*.webm`.

The script's scratch files go in `$TMPDIR/tillus-demo`, never in the repo.

## 2. Convert to GIF (Claude does this)

ffmpeg isn't installed on the machine; use it through Docker, with a palette so the colors don't come out dithered:

```sh
in=~/Videos/Screencasts/<file>.webm
docker run --rm -v "$(dirname "$in")":/in -v "$PWD/docs":/out linuxserver/ffmpeg \
  -i "/in/$(basename "$in")" \
  -vf "fps=12,scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=bayer:bayer_scale=4" \
  -y /out/demo.gif
```

Trim with `-ss <start> -t <duration>` before `-i` if needed. Aim for under 5 MB: if it comes out bigger, drop to `fps=10` or `scale=800`. Look at the result (Read the GIF) before swapping it into the README.
