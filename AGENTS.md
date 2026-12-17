# kickoff plugin

A Claude Code plugin that sets up projects so any coding agent can work in them, and makes agents ask before they commit, push or open a pull request. It is used on real projects, so a mistake here can block someone's shell commands or let an unapproved commit through.

The plugin is in `kickoff/`. The catalog that lets people install it from this repository is `.claude-plugin/marketplace.json`. Run the commands below from the repository root.

This repository is public. Keep personal details, local paths and real project names out of files, examples and commits.

## How the parts connect

- `kickoff/skills/` holds the interview and the judgement. `kickoff/scripts/scaffold.mjs` writes the files that are identical in every project. Put anything that should never vary in the script, not in a skill.
- `kickoff/templates/approval-gate.mjs` runs in three places: as this plugin's hook, copied into projects for Copilot, and copied into `~/.copilot`. It must stay a single file that uses only Node built-ins and understands both Claude's and Copilot's input.
- The list of gated actions is written three times, because each agent needs its own format: `approval-gate.mjs`, `ASK_PATTERNS` in `scaffold.mjs`, and `templates/approval.rules`. When you change one, review the other two.
- `kickoff/templates/commit-msg` runs under plain `sh` on every system, so avoid bash-only syntax. `scaffold.mjs` fills in `{{TYPES}}`, and its `verify` command reads the `types='...'` line.
- Changing a template does not change projects that were already set up. `/kickoff:check` reports their files as `differs`.
- This repository uses the plugin's own setup. `.githooks/commit-msg`, `.codex/rules/approval.rules` and `.github/hooks/` are copies made by `scaffold.mjs`, so edit the files in `kickoff/templates/` instead. To refresh a copy, delete it and run `node kickoff/scripts/scaffold.mjs project .`.

## Behaviour to keep

- `scaffold.mjs` never overwrites a file. It merges JSON settings, appends missing lines, and reports anything else as `differs`.
- When the approval check cannot read its input, it asks. It prints nothing for commands that are not gated, so the agent's normal permissions apply.
- Setup writes nothing until the user agrees.
- The plugin is GPL-3.0-or-later, but `kickoff/templates/` and everything written into a user's project is 0BSD, so setup never affects a project's own license. Keep code that gets copied into projects in `templates/`.
- No dependencies. Everything runs on Node 20 and git, on Windows, macOS and Linux.

## Editing skills

- `${CLAUDE_PLUGIN_ROOT}` is filled in inside `SKILL.md` and `hooks.json`, but not in files under `references/`. Describe the location in words there.
- Check the official docs before changing what we say about an agent. Then update the "Checked against" date in `kickoff/skills/setup/references/agents.md`. Say so when something is not confirmed.

## Checking your work

```
node --test kickoff/tests/enforcement.test.mjs
claude plugin validate .
claude plugin validate ./kickoff
```

Both should end with "Validation passed". The only known warning is the missing icon, which matters only for the public plugin directory.

Add a test for every change to the approval check, the commit check or the script. For a change to a skill, also try it in a throwaway folder with `claude --plugin-dir ./kickoff`.

Do not run `scaffold.mjs machine` without `--dry-run` as a test, because it edits the user's real settings. The tests show how to redirect it with `CLAUDE_CONFIG_DIR`, `CODEX_HOME` and `COPILOT_HOME`.

## Releasing

When the plugin is installed from this folder, Claude Code runs these files directly. Every edit, and every branch switch, applies to all of the user's projects from their next session, with no release step. Run the tests before you finish: if `approval-gate.mjs` crashes, Claude Code carries on without the plugin's approval check.

Copies installed from a git host update only when `version` in `kickoff/.claude-plugin/plugin.json` changes, so raise it when behaviour changes. Keep the description the same in `plugin.json` and `.claude-plugin/marketplace.json`, and update `kickoff/README.md` if commands, rules or limits changed.

## Git

- Get the user's approval before every commit, push, and pull or merge request. First show what will be included and the exact message or description. If your tool shows its own approval prompt for the command, that prompt is the approval; otherwise ask in chat and wait for a yes. Each approval covers one action.
- Commit messages are a single line in Conventional Commits format: `type(scope): summary`. Mark breaking changes with `!`. No body, footers or co-author trailers.
- Allowed types: feat, fix, docs, style, refactor, perf, test, build, ci, chore, revert.
- In a new clone, run `git config core.hooksPath .githooks` once so the commit message check runs.
