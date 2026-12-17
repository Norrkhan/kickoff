# kickoff

A Claude Code plugin that sets up new and existing projects. It interviews you about the project, proposes a small set of files, and writes them once you agree. It works for code, TTRPG session prep, research and documents.

Projects it sets up can be used with Claude Code, Codex, Copilot and other agents. Unless you choose otherwise, every commit, push and pull request needs your approval, and commit messages are single-line Conventional Commits with no co-author.

## Install

You need Claude Code, git and Node.js 20 or later.

```
claude plugin marketplace add Norrkhan/kickoff
claude plugin install kickoff@kickoff
```

The plugin asks for approval before commits, pushes and pull requests in every Claude Code project on the computer, not only the ones it set up. To stop that, disable it with `claude plugin disable kickoff@kickoff`.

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
| `.claude-plugin/` | The catalog Claude Code reads to install the plugin |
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

To use your own clone in every project, run `claude plugin marketplace add ./` in place of the first install command. Claude Code then runs the plugin straight from the clone, so your edits apply from the next session, or after `/reload-plugins`. If you move the clone, remove the marketplace with `claude plugin marketplace remove kickoff` and add it again.

Copies installed from GitHub update only after `version` in `kickoff/.claude-plugin/plugin.json` is raised.

## License

Copyright (C) 2026 Norrkhan

kickoff is free software under the [GNU General Public License](LICENSE), version 3 or any later version. It comes with no warranty.

The files in `kickoff/templates/`, and everything setup writes into your projects, are under the [0BSD license](kickoff/templates/LICENSE) instead. You can use them in any project without conditions, so using kickoff does not affect your own project's license.
