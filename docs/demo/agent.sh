#!/usr/bin/env bash
# Puts Claude Code in a predictable state for the README GIF.
# Always uses the cheapest model (haiku): only the colors matter here.
#   working  -> keeps working for a long time (yellow)
#   done     -> answers quickly and hands back the turn (green)
#   ask      -> asks permission to write a file (red)
set -euo pipefail
dir="${TMPDIR:-/tmp}/tillus-demo"
mkdir -p "$dir" && cd "$dir"
for i in $(seq 1 12); do [ -f "note-$i.txt" ] || seq 1 $((i * 40)) | sed "s/^/line /" > "note-$i.txt"; done

case "${1:-}" in
  working) prompt="Read each note-*.txt file here one at a time with the Read tool, and after each one say how many lines it has. Don't use Bash." ;;
  done)    prompt="Write a haiku about terminals." ;;
  ask)     prompt="Create a file called todo.txt with three lines about refactoring." ;;
  *) echo "usage: $0 working|done|ask" >&2; exit 1 ;;
esac
# default mode so that "ask" really stops at the permission prompt, whatever the user's settings say
exec claude --model haiku --permission-mode default "$prompt"
