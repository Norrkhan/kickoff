# Kickoff

One plugin for Claude Code and Codex. Kickoff interviews you, drafts shared project instructions and previews changes before writing. It works for code, research, documents and tabletop campaigns. Git controls are optional. Installing the plugin registers no global hooks.

**Upgrading from 0.1.0** removes the automatic Claude plugin hook on reload. Existing project and user files remain active. To keep global coverage, explicitly select Claude and all approvals in Kickoff's machine skill. Check existing settings for overlap.

## Install from a local clone

Use Node.js 20 or later. Git is needed for repository operations. Run the relevant pair from the repository root.

### Claude Code

```sh
claude plugin marketplace add ./
claude plugin install kickoff@kickoff
```

### Codex

```sh
codex plugin marketplace add .
codex plugin add kickoff@kickoff
```

Start a fresh session. Both hosts load the same skills and scripts from `kickoff/`. For a published version, replace the local marketplace path with `Norrkhan/kickoff` once the corresponding catalog is available there.

## Use

In Claude Code run a command below. In Codex select the corresponding Kickoff skill or ask for it by name, for example “Use Kickoff setup for my research notes. Leave Git alone.”

| Claude Code | Kickoff skill in Codex | Purpose |
|---|---|---|
| `/kickoff:setup` | setup | Draft project instructions and offer optional Git setup |
| `/kickoff:profile` | profile | Suggest, create and edit named agent and Git settings |
| `/kickoff:template` | template | Export and reuse project conventions and guidance |
| `/kickoff:git` | git | Inspect, configure or remove Git controls in one project |
| `/kickoff:machine` | machine | Remember preferences or separately manage global approval rules |
| `/kickoff:doctor` | doctor | Diagnose the environment, plugin versions, CLI discovery and hook activation |
| `/kickoff:check` | check | Audit instructions, references and configured protections by severity |
| `/kickoff:update` | update | Preview template upgrades or register matching legacy files |
| `/kickoff:rollback` | rollback | Undo the last recorded operation in this clone |
| `/kickoff:remove` | remove | Reverse all recorded project changes with conflict checks |

Try `/kickoff:profile suggest .` or ask Codex to “Use Kickoff setup with the research profile.” Suggestions are optional. Personal profiles and reusable templates stay outside the project. See the [profile and template guide](kickoff/README.md#profiles-and-templates-in-06).

Kickoff stores shareable project metadata in `.kickoff/project.json`. Recovery copies stay in the user's private Kickoff directory. Review the preview before applying an update or undo.

Both diagnostic commands are read-only. To run the static checks directly from the repository root, use `node kickoff/scripts/diagnostics.mjs doctor .` or `node kickoff/scripts/diagnostics.mjs check . --json`.

See the [guide](kickoff/README.md) for examples, scopes, limitations and migration instructions.

## Development

The Claude and Codex catalogs point to the same folder. Update both plugin manifests together. This repository opts into Git controls. For a fresh clone check for existing hooks first, then enable the repository hook with `git config core.hooksPath .githooks`.

```sh
node --test kickoff/tests/enforcement.test.mjs
claude plugin validate .
claude plugin validate ./kickoff
```

## License

Copyright (C) 2026 Norrkhan

kickoff is free software under the [GNU General Public License](LICENSE), version 3 or any later version. It comes with no warranty.

The files in `kickoff/templates/`, and everything setup writes into your projects, are under the [0BSD license](kickoff/templates/LICENSE) instead. You can use them in any project without conditions, so using kickoff does not affect your own project's license.
