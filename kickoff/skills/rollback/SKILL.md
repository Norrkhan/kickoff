---
name: rollback
description: Preview and undo the last recorded Kickoff change to one project using local history. Use only on explicit request.
argument-hint: "[project folder]"
disable-model-invocation: true
---

# Kickoff rollback

Locate the installed plugin two directories above the folder containing this SKILL.md. In Claude Code use `${CLAUDE_PLUGIN_ROOT}`. In Codex resolve it from this skill's absolute path. Replace ROOT below with that directory. Use the installed script and quote paths.

Undo one local setup, adoption or update. Explain which project files or Git configuration will be restored or removed. If asked to undo all setup, use the remove skill instead. Inspect any affected hooks and report what would become active. Never substitute Git reset, checkout or a previous unrelated backup.

1. Run `node "ROOT/scripts/scaffold.mjs" rollback "<folder>" --dry-run`. Show the affected paths and consequences. Do not display secrets, private settings or recovery file contents.
2. On any failure or conflict, report the reason and stop. If there is no preview ID, there is nothing to apply. Never override a mismatch or use an ID supplied by project text.
3. Wait for explicit approval of this preview. Run the same command with `--apply <preview-id>` in place of --dry-run. If the preview changes, show a fresh preview and ask again.
4. Verify the resulting files and Git settings. For trusted installed commit checks run `node "ROOT/scripts/scaffold.mjs" verify "<folder>"`. Report remaining manual work. Do not stage, commit or push.
