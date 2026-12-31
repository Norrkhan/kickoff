---
name: machine
description: Inspect, save or reset Kickoff personal defaults shared by Claude and Codex, or separately manage global Git approval settings on explicit request.
disable-model-invocation: true
---

# Personal preferences and global controls

Locate this installed plugin from the path of this SKILL.md, two directories above its containing folder. In Claude Code use `${CLAUDE_PLUGIN_ROOT}`. In Codex resolve the absolute path from the skill location. Replace ROOT below with that directory. Run from the target folder and quote paths. Never use a project's own copy of the script unless it is the selected plugin.

Start with `node "ROOT/scripts/scaffold.mjs" preferences show`. Explain the difference between remembered answers for future setups and applying approval settings to every project. Only perform the requested task.

## Personal preferences

Each approval group supports `always` (require approval), `never` (add no requirement) and `ask` (decide during Git setup for each project). Use one `--approval action=mode` per change, for example `--approval commit=ask`. Preserve the other groups unless the user requests a complete list. A project decision must never be saved as a new default implicitly. Global settings accept only an explicit, fixed --approvals list.

Read ROOT/skills/git/SKILL.md for the available flags. Confirm agents and whether to suggest Git by default (--git or --no-git). Ask which Git choices to remember. Preview `node "ROOT/scripts/scaffold.mjs" preferences save <flags> --dry-run`. Omitted fields keep their current values. For reset use `preferences reset --dry-run`. Show the path and changes, wait for agreement, repeat without --dry-run and verify with preferences show. Never put personal defaults in a project. Reset leaves installed controls intact.

## Global approval settings

Only on explicit request, confirm the affected agents and approval categories. Check official documentation using ROOT/skills/setup/references/agents.md. Preview `node "ROOT/scripts/scaffold.mjs" machine --agents <list> --approvals <actions> --dry-run`. Explain all affected paths, potential extra prompts and conflicts. This installs approval settings only, without modifying personal preferences, commit hooks or attribution. Wait for approval before repeating without --dry-run. Report conflicts, repeat preview and advise restarting the affected agents. For inspection, updates or disabling use ROOT/skills/git/controls.md.
