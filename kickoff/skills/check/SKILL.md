---
name: check
description: Check an existing project's agent setup (AGENTS.md, CLAUDE.md, commit check, approval rules, skills) for missing, outdated or contradictory parts, then offer fixes. Use when the user asks whether a project's agent configuration is still good, after cloning a project on a new machine, when an agent ignores a project rule, or when adding another agent to a project.
argument-hint: "[project folder]"
---

# Check a project's setup

Locate this installed plugin from the path of this SKILL.md, two directories above its containing folder. In Claude Code use `${CLAUDE_PLUGIN_ROOT}`. In Codex resolve the absolute path from the skill location. Replace ROOT below with that directory. Run from the target folder and quote paths. Never use a project's own copy of the script unless it is the selected plugin.

Find what no longer works and what is no longer true. Report first, and change nothing until the user agrees.

1. If `.kickoff/project.json` exists, run `node "ROOT/scripts/scaffold.mjs" update "<folder>" --dry-run` first. Compare the recorded options with project instructions. Report available updates, missing or customized files, and shared files separately. Never apply a preview during an audit. For projects without metadata, offer the update skill for reviewed adoption. Inspect actual instructions, agent files and Git controls, using ROOT/skills/git/controls.md. Use the project's intended policy, not the current user's saved defaults. Run `node "ROOT/scripts/scaffold.mjs" project "<project folder>" --agents <list> --no-git --dry-run` for basic setup. Only where Git controls were requested, also preview the git scope with explicit flags from ROOT/skills/git/SKILL.md matching the project. Read types, single_line and coauthors from the commit hook. Legacy hooks default to single-line and no co-authors. Never flag intentionally omitted agents, Git controls or repository files as missing. If uncertain, ask. For a Git-only project skip the basic setup check. Treat differs as a reason to compare, not permission to replace.

2. Read `AGENTS.md` and everything it points to, then compare it with the project:
   - Do the commands still exist? Run only safe checks. Do the paths exist?
   - Does anything contradict the code, another instruction file, or itself?
   - Is it over 200 lines, or full of things an agent can read from the project?
   - Is there a concrete way to check work?

3. Look for rules that only one agent sees: content in `CLAUDE.md` or `.github/copilot-instructions.md` that belongs in `AGENTS.md`, and skills in `.claude/skills/` with no copy in `.agents/skills/`.

4. For each agent configured here, check the docs listed in `ROOT/skills/setup/references/agents.md` for changes to the formats this project uses.

Report what is broken first, then what is outdated, then optional improvements. Give the file and the proposed change for each. If everything is fine, say so in a sentence. Apply only what the user picks, and get approval before committing.
