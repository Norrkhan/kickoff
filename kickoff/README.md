# Kickoff

Use the [installation instructions](../README.md) from the repository checkout. Both hosts use the same skills. Node.js 20+ runs the scripts without extra dependencies.

## Workflows

- **setup** inspects a folder, asks about the project, shows an AGENTS.md draft and waits for agreement. Claude projects get a CLAUDE.md import and secret-read restrictions. Git is off on first use.
- **git** manages one project's Git settings independently. Ask for status, a change or guided removal. You can configure approvals without a commit hook or enforce commit conventions without approvals.
- **machine** remembers defaults for future setup interviews. Installing global approval settings is a separate, explicit choice. No global commit format or attribution change is applied.
- **doctor** checks the runtime, personal preference format, launcher discovery, plugin versions and hook configuration.
- **check** reviews instruction quality and project protections. It respects intentional omissions and separates evidence from suggestions.

In Claude Code use `/kickoff:setup`, `/kickoff:git`, `/kickoff:machine`, `/kickoff:doctor` and `/kickoff:check`. In Codex select the skill under Kickoff. Example prompts include “Use Kickoff machine to remember Claude and Codex, with Git off” and “Use Kickoff git to ask only before pushing in this repository.”

## Profiles and templates in 0.6

Use `/kickoff:profile` and `/kickoff:template` in Claude Code or select the corresponding skill in Codex. Both hosts share the local library in `~/.kickoff/profiles/` and `~/.kickoff/templates/`. KICKOFF_HOME changes the base directory. Keep it outside project folders. Examples below run from the plugin directory. Review previews before repeating without --dry-run.

### Profiles

A profile is a named set of agent and Git choices. Setup inspects top-level file and folder names to suggest candidates. Empty or mixed folders may have zero or multiple matches. You choose whether to use one. The four built-in profiles inherit any setting they do not specify, including personal agents and approvals.

| Built-in | Explicit choices |
|---|---|
| development | Enable Git and Conventional Commits |
| research | Skip Git and disable the commit format check |
| ttrpg | Enable Git and suggest session, lore, npc, rules, docs, fix and chore as commit types |
| documentation | Skip Git and disable the commit format check |

```sh
node scripts/scaffold.mjs profile list
node scripts/scaffold.mjs profile suggest ./example
node scripts/scaffold.mjs profile create personal --profile development --agents claude,codex --approval commit=ask --dry-run
node scripts/scaffold.mjs profile show personal
node scripts/scaffold.mjs profile edit personal --multiline --dry-run
node scripts/scaffold.mjs preferences show --profile personal
node scripts/scaffold.mjs project ./example --profile personal --approval commit=always --dry-run
node scripts/scaffold.mjs profile remove personal --dry-run
```

Creating a custom profile takes a snapshot of the effective settings. It stays independent of later preference changes. Use --kind development, research, ttrpg, documentation or general to classify it. A named base supplies the initial kind when available. Built-ins are read-only. Library names start with a lowercase letter, use lowercase letters, digits and hyphens and have a maximum length of 48.

### Templates

A template carries portable Git choices and optional guidance for drafting AGENTS.md. Create one from scratch or export one recorded configuration. If the source has multiple configurations in .kickoff/project.json, inspect them and choose --config 0 for the first, --config 1 for the second and so on. Without metadata use template create.

```sh
node scripts/scaffold.mjs template create article --profile research --blocks sources,originals,editorial --dry-run
node scripts/scaffold.mjs template export service ./source --kind development --blocks tests,regression,privacy --dry-run
node scripts/scaffold.mjs template list
node scripts/scaffold.mjs template show service
node scripts/scaffold.mjs preferences show --template service --profile personal
node scripts/scaffold.mjs template apply service ./destination --profile personal --approval commit=always --dry-run
node scripts/scaffold.mjs project ./destination --template article --write-guide --dry-run
node scripts/scaffold.mjs template remove article --dry-run
```

Export reads only the project record. It transfers Git enablement and, when enabled, format, line count policy, attribution, ignore choices and recognized commit types. An unrecognized type causes the whole type list to be omitted. Review the destination types. Source agent lists, approval decisions, names, paths, files and free text stay behind. The available [guidance blocks](templates/guidance.json) are tests, regression, sources, originals, continuity, spoilers, editorial and privacy. Omit --blocks for configuration alone.

The template skill adapts the draft to the project during the interview. The script prints the draft by default. Optional --write-guide creates the exact English starter only if AGENTS.md is absent and tracks it for rollback. Existing or edited instructions are preserved. Removing a local template or profile leaves projects intact.

### Resolution order

Explicit project flags take priority over a selected profile, followed by the template, personal preferences and built-in defaults. Custom profiles contain complete settings, so combine them with a template when you want the profile's Git rules and the template's guidance. Preview with preferences show and the same selectors. Answer pending ask decisions for that project. Setup records resolved choices without library names. Selectors do not apply to adoption, global installation or maintenance.

## Read-only diagnostics in 0.5

Run `/kickoff:doctor` for problems specific to the machine or clone. Use `/kickoff:check` for an audit of project guidance. In Codex select the corresponding Kickoff skill. Both skills start with an offline script. From the plugin folder:

```sh
node scripts/diagnostics.mjs doctor ./example
node scripts/diagnostics.mjs check ./example --json
```

The folder defaults to the current directory. Both accept --json. Reports contain version, mode, severity counts and findings with stable codes, messages and optional file and line numbers. Exit 0 means no critical findings or warnings, 1 means at least one critical finding or warning, and 2 means invalid usage or an incomplete run. Review items and tips do not fail a check.

- Doctor inspects the current process PATH, Node, Git, selected and optional launchers, preferences, package manifests and matching cache entries. It excludes launchers inside the inspected project. A different terminal can have a different PATH. Only the skill checks host listings where available. Cache presence alone cannot prove activation.
- Both inspect recorded file fingerprints, the effective commit hook path and references to approval scripts. They use Node syntax checking on approval scripts via stdin and look for Codex prompt rules. No project hook, installer, test command or Git write runs during the static checks. A path match cannot prove that a live approval prompt will appear.
- Check examines AGENTS.md, CLAUDE.md, .claude/CLAUDE.md and .github/copilot-instructions.md. It flags possible exposed credentials without echoing lines, local links, missing npm scripts and script paths, possible English or Spanish approval conflicts, repeated instructions and verification gaps. The skill reviews these signals against project context, nested instructions and CI before recommending changes.
- Linked files and files over 1 MiB are skipped. Heuristics can miss issues or flag examples. Inspect possible secrets privately. The scanner is not an exhaustive secret detector. For an older project, missing metadata is informational.

## Preferences and previews

Personal settings live in `~/.kickoff/preferences.json` or the directory specified by KICKOFF_HOME. Both installations share this file. Only preferences save and reset change it. Explicit flags override saved values for one run. Without preferences, setup suggests all three agents and skips Git. If you opt into Git, defaults enable ignore entries, single-line Conventional Commits without co-authors and all approval groups.

From the plugin directory, preview any example below. Remove --dry-run to apply it after review. The script handles deterministic files. The skill writes AGENTS.md and handles git init separately.

```sh
node scripts/scaffold.mjs preferences show
node scripts/scaffold.mjs preferences save --agents claude,codex --git --approvals push,pr --dry-run
node scripts/scaffold.mjs preferences reset --dry-run
node scripts/scaffold.mjs project ./example --no-git --dry-run
node scripts/scaffold.mjs project ./example --git --multiline --keep-attribution --dry-run
node scripts/scaffold.mjs git ./example --no-format --no-ignore --keep-attribution --approvals push --dry-run
node scripts/scaffold.mjs git ./example --format --approvals none --dry-run
node scripts/scaffold.mjs machine --agents claude,codex --approvals all --dry-run
```

| Choice | Flags |
|---|---|
| Target agents | --agents claude,codex,copilot or a subset |
| Include Git in project setup | --git or --no-git |
| Add ignore entries | --ignore or --no-ignore |
| Conventional subject check | --format or --no-format, optionally --types feat,fix,docs |
| Body under a conventional subject | --single-line or --multiline |
| Co-author trailers and Claude attribution | --keep-attribution permits trailers and preserves settings. --no-attribution rejects trailers when the hook is enabled and disables default Claude attribution unless customized |
| Approval groups | --approvals all, none or a comma-separated selection of commit,push,pr,merge,rebase |
| Individual preferences | Repeat --approval action=always, action=never or action=ask for individual groups |

### Decide per project

Version 0.3 reads older approval lists and saves one mode per group. `always` requests approval, `never` adds no requirement and `ask` asks during Git setup for each project. Existing rules remain active. A full --approvals list replaces all groups before individual overrides. Global installation takes a fixed list only.

```sh
node scripts/scaffold.mjs preferences save --git --approvals all --approval commit=ask --dry-run
node scripts/scaffold.mjs project ./example --git --approval commit=always --dry-run
node scripts/scaffold.mjs git ./example --approval commit=never --dry-run
```

With unresolved choices the script stops before writing, including during preview. The skill asks for a decision and repeats the command with the answers. Project overrides leave personal preferences unchanged. Use --no-git in project scope to skip the questions and all Git changes.

The commit group includes cherry-pick, revert, am, commit-tree and subtree. Push includes send-pack. The pr group covers pull and merge request writes, including merging a PR. The merge group covers local git merge. Claude and Copilot also check some connector operations and repository creation with push controls. Ambiguous API writes may prompt for any enabled group.

## Project maintenance in 0.4

Use `/kickoff:update`, `/kickoff:rollback` or `/kickoff:remove` in Claude Code, or select the corresponding Kickoff skill in Codex. The script previews by default. Review the operation, then pass the exact ID returned by that preview to apply it.

```sh
node scripts/scaffold.mjs update ./example --dry-run
node scripts/scaffold.mjs update ./example --apply <preview-id>
node scripts/scaffold.mjs rollback ./example
node scripts/scaffold.mjs remove ./example
```

- **Setup** writes `.kickoff/project.json` with the schema, plugin version, selected project options and SHA-256 fingerprints of the files it manages. Each file references its configuration so separate Git and project runs can coexist. Only generated or merged files and explicitly adopted templates are registered. Review this file with your team before committing it. It contains no backups or machine paths.
- **Update** renders dedicated templates with recorded choices, independent of the current personal defaults. It skips missing and edited files. Shared settings, ignore entries and attributes are reported for manual review. A file's recorded version can differ from the latest run. Review the project and any executable hook changes before approval, especially in a fresh clone.
- **Rollback** undoes the last local setup, adoption or update. **Remove** restores the starting state across the entire local history. Both check exact contents first. A conflict aborts the operation. Later edits must be reconciled manually. Use the guided [selective removal steps](skills/git/controls.md) for individual controls. Empty directories can remain.
- **Recovery** covers script writes and local hooksPath changes. It excludes git init, handwritten AGENTS.md, optional files created by the agent, personal preferences and global settings. New or unrelated hooks may prevent restoring hooksPath. The commands never reset Git history.

### Older projects and other clones

If there is no metadata, first inspect the existing setup. Pass matching project options explicitly. For example, preview a project with Claude and Codex and approval only for pushes.

```sh
node scripts/scaffold.mjs project ./example --adopt --git --agents claude,codex --approvals push --dry-run
```

After reviewing the list, repeat without --dry-run. Adoption ignores personal preferences and registers only matching dedicated templates, leaving their contents untouched. Nonmatching legacy versions and shared files need a manual comparison. Use the git scope instead of project for Git-only adoption.

Recovery data lives under `~/.kickoff/history/` or `KICKOFF_HOME/history/`, keyed by the local project path. Keep it private and outside the project. It can contain original settings, including secrets. Moving or cloning a project does not transfer recovery history. Without that history Kickoff cannot safely remove earlier installations. A fresh clone can still update tracked templates and roll back its own updates. If interrupted during a write, preserve the local .lock file for manual recovery and inspect the project before retrying.

## Verification and migration

When using the commit hook, review existing hooks before setting `git config core.hooksPath .githooks` in each fresh clone. Preserve an existing hooks path and integrate checks manually if needed. Run `node scripts/scaffold.mjs verify ./example` only with trusted hooks. Git's own merge subjects are allowed.

Version 0.2 removes the automatic global Claude hook. On upgrade, ask machine to install Claude approvals if you want them everywhere. Previously installed files remain. Existing settings are merged, missing lines appended and differing templates reported as differs. Skipping a feature, uninstalling the plugin or resetting preferences leaves existing protections in place. To change or remove them, ask git for project controls or machine for global controls. The skill reviews ownership and proposes a targeted diff before editing. Check both scopes. See [removal steps](skills/git/controls.md).

## Limits

- Claude and Copilot hook scripts need Node. Text matching may prompt for quoted examples and cannot see inside script files. Git pull can create a merge commit without triggering the approval check.
- Codex uses prefix rules in trusted projects. With all groups enabled, certain global Git options can prompt even for reads. With a subset, commands such as `git -C path push` may go unmatched. Rules and agent permission modes vary. Verify live prompts in the intended environment.
- Copilot cloud sessions cannot provide interactive approval. A remote squash merge can add trailers outside the local commit hook.
- Other agents may rely entirely on written instructions. No approval mechanism here guarantees interception of every possible operation.
