---
name: machine
description: Apply the approval rule for commits, pushes and pull requests to this whole computer, for Claude Code, Codex and Copilot.
disable-model-invocation: true
---

# Apply the approval rule to this computer

While this plugin is enabled, its hook already asks before commits, pushes and pull or merge requests in every Claude Code project. This skill adds the same rule to the user-level configuration of each agent, so it also covers Codex and Copilot, and Claude Code if the plugin is turned off.

1. Find which agents are in use: look for `~/.claude`, `~/.codex` and `~/.copilot`, and ask about any others. A folder can be left over from an old install, so confirm the list with the user.

2. Show what would change:

   ```
   node "${CLAUDE_PLUGIN_ROOT}/scripts/scaffold.mjs" machine --agents <list> --dry-run
   ```

   - Claude Code: adds ask rules to `~/.claude/settings.json` and turns off commit and PR attribution. The previous file is kept as `settings.json.before-kickoff`.
   - Codex: adds `~/.codex/rules/kickoff-approval.rules`.
   - Copilot: adds a hook in `~/.copilot/hooks/`, which needs Node.js.

3. After the user agrees, run it again without `--dry-run`, then report each file that changed. Tell them to restart Codex and Copilot.

4. For an agent without a template, follow "An agent that is not listed" in `${CLAUDE_PLUGIN_ROOT}/skills/setup/references/agents.md`, using that agent's user-level configuration.

The commit message format is not applied machine-wide on purpose. It would reject commits in other people's projects that use a different convention, and a global git hooks folder switches off the hooks those projects ship.

To undo: delete the Codex and Copilot files above, and remove the added rules from `~/.claude/settings.json`.
