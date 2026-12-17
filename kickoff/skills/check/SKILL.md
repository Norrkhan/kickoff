---
name: check
description: Check an existing project's agent setup (AGENTS.md, CLAUDE.md, commit check, approval rules, skills) for missing, outdated or contradictory parts, then offer fixes. Use when the user asks whether a project's agent configuration is still good, after cloning a project on a new machine, when an agent ignores a project rule, or when adding another agent to a project.
argument-hint: "[project folder]"
---

# Check a project's setup

Find what no longer works and what is no longer true. Report first, and change nothing until the user agrees.

1. Run the script. It writes nothing in this mode:

   ```
   node "${CLAUDE_PLUGIN_ROOT}/scripts/scaffold.mjs" project "<project folder>" --dry-run
   ```

   Read the allowed types from an existing `.githooks/commit-msg` and pass them with `--types`, otherwise a customised list shows as `differs`. `create` means missing, `merge` means incomplete, and `differs` means someone changed it, possibly on purpose. Read the file before calling it a problem, and respect exceptions written in `AGENTS.md`.

2. Read `AGENTS.md` and everything it points to, then compare it with the project:
   - Do the commands still exist and run? Do the paths exist?
   - Does anything contradict the code, another instruction file, or itself?
   - Is it over 200 lines, or full of things an agent can read from the project?
   - Is there a concrete way to check work?

3. Look for rules that only one agent sees: content in `CLAUDE.md` or `.github/copilot-instructions.md` that belongs in `AGENTS.md`, and skills in `.claude/skills/` with no copy in `.agents/skills/`.

4. For each agent configured here, check the docs listed in `${CLAUDE_PLUGIN_ROOT}/skills/setup/references/agents.md` for changes to the formats this project uses.

Report what is broken first, then what is outdated, then optional improvements. Give the file and the proposed change for each. If everything is fine, say so in a sentence. Apply only what the user picks, and get approval before committing.
