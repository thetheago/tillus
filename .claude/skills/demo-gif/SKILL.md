---
name: demo-gif
description: Record or redo the README GIF (docs/demo.gif) showing Claude Code agents running in Tillus with each terminal's status. Use when asked to update the GIF, the README demo, or a screenshot showing the Claude status.
---

# Tillus demo GIF

The GIF shows the main point of the README: several agents running side by side, each in one color. Claude **always runs with `--model haiku`** (see CLAUDE.md): the quality of the answer doesn't matter, only the states do.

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
