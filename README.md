# Claude Code project setup plugin

This folder contains `kickoff`, a Claude Code plugin that sets up new and existing projects. It interviews you about the project, proposes a small set of files, and writes them once you agree. It works for code, TTRPG session prep, research and documents.

Projects it sets up can be used with Claude Code, Codex, Copilot and other agents. Unless you choose otherwise, every commit, push and pull request needs your approval, and commit messages are single-line Conventional Commits with no co-author.

## Install

You need Claude Code, git and Node.js 20 or later. Run these from this folder:

```
claude plugin marketplace add ./kickoff
claude plugin install kickoff@kickoff
```

Claude Code runs the plugin straight from this folder, so if you move it, remove the marketplace with `claude plugin marketplace remove kickoff` and add it again.

## Use

1. Open a project in Claude Code and run `/kickoff:setup`, with a short description if you like: `/kickoff:setup notes for my D&D campaign`.
2. Run `/kickoff:machine` once if you want Codex and Copilot to ask for approval in every project on this computer. Claude Code already does while the plugin is enabled.
3. Run `/kickoff:check` in a project later to find setup that is missing or out of date.

The [plugin README](kickoff/README.md) covers the rules, the limits and what each new clone needs.

## What is in here

| Path | Contents |
|---|---|
| `kickoff/skills/` | The three commands, plus the interview questions and templates they use |
| `kickoff/scripts/scaffold.mjs` | Writes the files that are the same in every project |
| `kickoff/templates/` | The approval check, the commit message check and the Codex rules |
| `kickoff/hooks/` | Turns on the approval check in Claude Code |
| `kickoff/tests/` | Tests for the approval check, the commit check and the script |
| `AGENTS.md` | Instructions for agents working on the plugin; `CLAUDE.md` only imports it |
| `.githooks/`, `.claude/`, `.codex/`, `.github/` | The plugin's own commit and approval rules, applied to this repository |

## Change it

After cloning this repository, turn on the commit message check once:

```
git config core.hooksPath .githooks
```

The questions setup asks are in [project-types.md](kickoff/skills/setup/references/project-types.md), which is the easiest place to start. To try your changes without installing:

```
claude --plugin-dir ./kickoff
```

Run the tests before relying on a change:

```
node --test kickoff/tests/enforcement.test.mjs
```

If you installed the plugin from this folder, your edits apply in every project from the next session, or after `/reload-plugins`. Copies installed from a git host update only after you raise `version` in `kickoff/.claude-plugin/plugin.json`.
