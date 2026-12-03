# Tillus

Linux terminal (Tauri + xterm.js) with splits, sessions in the sidebar, and Claude Code status for each terminal.

## Running Claude for tests, demos, and samples

Whenever Claude Code needs to run *inside* Tillus to test the status integration, record a GIF or screenshot, or generate any sample, use the cheapest model:

```sh
claude --model haiku
```

Never use Opus/Sonnet for this: the goal is only to make the states (working / done / asking for permission) show up, and the quality of the answer doesn't matter. Keep the prompts short and in a scratch directory, never in this repo.

`docs/demo/agent.sh working|done|ask` already does this (haiku + a fixed prompt for each state). For any scenario (testing the integration, a screenshot, the README GIF), follow the `claude-no-tillus` skill (`.claude/skills/claude-no-tillus/`).

## Build

- `make deb` builds everything in Docker (frontend, Rust tests, and the `.deb` in `out/`). Without Docker you can only build the frontend: `npm run build`.
- `src-tauri/Cargo.lock` is versioned: builds use exactly those versions (protects against a compromised crate version slipping in silently). To update: Dependabot opens weekly PRs; to do it by hand, `cargo update` inside the build image. The `gtk` dependency has to be the same minor version `tauri` uses (only one `gtk-sys` can link `gtk-3`); use `glib` through `gtk::glib`, never as a separate dependency.
- CI in `.github/workflows/`: `ci.yml` (Docker build + tests) and `security.yml` (CodeQL, npm/cargo audit, gitleaks, dependency review on PRs).

## Conventions

- Commit messages in Portuguese, `type: description` (`feat:`, `fix:`, `docs:`, `chore:`).
- Code comments in Portuguese. User-facing text goes through `src/i18n.ts` (en/pt).
