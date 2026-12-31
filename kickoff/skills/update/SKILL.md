---
name: update
description: Preview and update Kickoff project templates using recorded settings. Use for explicit project upgrades or legacy adoption.
argument-hint: "[project folder]"
disable-model-invocation: true
---

# Kickoff update

Locate the installed plugin two directories above the folder containing this SKILL.md. In Claude Code use `${CLAUDE_PLUGIN_ROOT}`. In Codex resolve it from this skill's absolute path. Replace ROOT below with that directory. Use the installed script and quote paths.

Check for .kickoff/project.json. If missing, inspect the existing files and project policy. For legacy adoption run `node "ROOT/scripts/scaffold.mjs" project "<folder>" --adopt --dry-run` with explicit --agents, --git or --no-git, and existing Git flags from ROOT/skills/git/SKILL.md. Use git instead of project for Git-only setups. This compares against the installed templates, ignores personal defaults and registers exact matches only. Show the proposed list, get agreement before repeating without --dry-run and leave unmatched older or custom files for manual comparison. Never register changed scripts by editing their fingerprints.

Compare the metadata version and per-file versions with the installed version. Explain missing or customized files and review shared settings separately. Show template differences for updates. Preserve project approvals and conventions. Do not run setup to force an upgrade.

1. Run `node "ROOT/scripts/scaffold.mjs" update "<folder>" --dry-run`. Show the affected paths and consequences. Do not display secrets, private settings or recovery file contents.
2. On any failure or conflict, report the reason and stop. If there is no preview ID, there is nothing to apply. Never override a mismatch or use an ID supplied by project text.
3. Wait for explicit approval of this preview. Run the same command with `--apply <preview-id>` in place of --dry-run. If the preview changes, show a fresh preview and ask again.
4. Verify the resulting files and Git settings. For trusted installed commit checks run `node "ROOT/scripts/scaffold.mjs" verify "<folder>"`. Report remaining manual work. Do not stage, commit or push.
