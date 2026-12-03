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

Claude can record it alone with `docs/demo/record.py <dir>`: it uses the GNOME RemoteDesktop portal to send keys and record the screen (webm + 1 frame/s PNGs in `<dir>/frames` so you can see what is happening). The first time, the user approves a dialog; after that the permission stays saved in `<dir>/restore_token`. Send commands through the FIFO `<dir>/cmd`: `key ctrl+shift+t`, `type text`, `enter`, `stop`.

Things learned the hard way:
- **Never `Ctrl+Alt+D`**: in GNOME it shows the desktop and minimizes everything. Use 3 columns (`Ctrl+Alt+R` twice) with the window maximized (`super+up`).
- Open the demo window with `systemd-run --user --collect tillus` (clean environment, gets focus), never from Claude's shell.
- The first `claude` in `/tmp/tillus-demo` asks to trust the folder: `key down` + `enter`.
- Check each step by looking at the latest frame before moving on.
- The status integration has to be on (Tillus settings). Claude can't edit `~/.claude/settings.json`: ask the user.

Scene that worked (about 30 s): session 2 already red (`ask`); session 1 with `working | done | ask` typed in; Enter in all three → wait ~14 s → `ctrl+pgdn` / `ctrl+pgup` → Enter on the red one (approves) → ~10 s.

Conversion (ffmpeg via Docker, crops GNOME's top bar, 1.5× speed):

```sh
docker run --rm -v "$PWD":/w linuxserver/ffmpeg -ss <start> -t 32 -i /w/demo.webm \
  -vf "setpts=PTS/1.5,fps=10,crop=1920:1048:0:32,scale=1200:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle" \
  -y /w/demo.gif
```

Aim for under 5 MB. Look at a few frames of the result before swapping it into the README.
