# kickoff

A Claude Code plugin that sets up projects so any coding agent can work in them. It interviews you, proposes a small set of files, and writes them once you agree. It works for code, TTRPG session prep, research, documents and other projects.

## Commands

| Command | What it does |
|---|---|
| `/kickoff:setup [description]` | Sets up a new or existing project |
| `/kickoff:check [folder]` | Finds missing, outdated or contradictory setup and offers fixes |
| `/kickoff:machine` | Adds the approval rule to your user-level Claude Code, Codex and Copilot settings |

## Standard rules

Every project gets these unless you ask for something different during setup:

- **Commit format.** Conventional Commits, one line, no co-author. A git hook in `.githooks/` checks this for every agent and for you. Merge messages written by git are allowed.
- **Approval.** You approve every commit, push, and pull or merge request.
- **Any agent.** Shared instructions live in `AGENTS.md`. `CLAUDE.md` only imports it.

While the plugin is enabled, its own hook asks for approval in every Claude Code project on the computer, including ones it did not set up. Rules written into a project work without the plugin, so they also apply on other computers.

## Install

From the folder that contains this one:

```
claude plugin marketplace add ./kickoff
claude plugin install kickoff@kickoff
```

To try it for one session without installing: `claude --plugin-dir ./kickoff`.

You need git and Node.js. Installed this way, the plugin runs straight from its folder, so edits apply from the next session. Copies installed from a git host update only when `version` in `.claude-plugin/plugin.json` is raised.

## In each new clone

Git does not turn on a project's hooks by itself. Run this once per clone:

```
git config core.hooksPath .githooks
```

## Limits

- The approval check reads the command text. It cannot see a commit made inside a script file, and it may ask about a command that only mentions `git push`.
- `git pull` is not gated, although it can create a merge commit.
- If Node.js is missing, the plugin's hook cannot run. The rules in the project and in your user settings still apply.
- GitHub can add co-author lines when it squash-merges a pull request. The git hook does not see those commits.
- Codex loads project rules only after you trust the project, and its docs call them experimental.
- Copilot's cloud agent cannot ask for approval, so it refuses gated actions.
- For an agent with no approval setting, the rule is only an instruction in `AGENTS.md`.

## Tests

```
node --test tests/enforcement.test.mjs
```
