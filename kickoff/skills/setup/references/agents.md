# What each agent reads

Checked against the official docs on 2026-12-31. Recheck the page for any file you are about to write.

| | Claude Code | Codex | Copilot |
|---|---|---|---|
| Instructions | `CLAUDE.md`, importing `AGENTS.md` | `AGENTS.md` | `AGENTS.md` |
| Project skills | `.claude/skills/` | `.agents/skills/` | `.github/skills/`, `.claude/skills/` or `.agents/skills/`, depending on the product |
| Project subagents | `.claude/agents/*.md` | `.codex/agents/*.toml` | `.github/agents/*.agent.md` |
| Approval rule | `permissions.ask` and optional `PreToolUse` in `.claude/settings.json` | `.codex/rules/*.rules` | `preToolUse` hook in `.github/hooks/*.json` |

When selected, the commit message check is a git hook, so it applies to every agent and to the user.

## Docs

- Claude Code: https://code.claude.com/docs/en/ followed by `memory`, `skills`, `sub-agents`, `output-styles`, `settings`, `permissions` or `hooks`
- Codex: https://developers.openai.com/codex (redirects to the current site; see agents-md, skills, rules, hooks, subagents)
- Copilot: https://docs.github.com/en/copilot/reference/custom-instructions-support and https://docs.github.com/en/copilot/reference/hooks-configuration
- Copilot in VS Code: https://code.visualstudio.com/docs/agent-customization/hooks

## Diagnostics

Use the host's installed plugin listing to confirm the active Kickoff version. Check local CLI help for available flags. Cache folders are implementation details and may be stale or absent. The Codex marketplace filter used by doctor was checked in local CLI help and is not confirmed across releases. Do not run real commits during a read-only audit.

## Limits to tell the user about

**Claude Code.** Ask rules prompt in every permission mode except `dontAsk`, which refuses the action instead. `claude -p` also refuses, because nobody can answer.

**Codex.** Rules are marked experimental and load only once the project is trusted. The docs do not say whether the desktop app and IDE extension use them, how they behave on Windows PowerShell, or what happens when approvals are turned off. Test with `codex execpolicy check --pretty --rules .codex/rules/approval.rules -- git commit -m "feat: x"`. A matching rule alone does not confirm a live prompt.

**Copilot.** The hook needs Node.js. In VS Code it runs for sessions whose target is Copilot, in a trusted workspace. The cloud agent and autopilot mode cannot ask, so they refuse gated actions. The cloud agent therefore cannot deliver work under the standard approval rule. If the user wants to use it, agree an exception with them first.

## An agent that is not listed

1. Find its official docs for three things: which instruction file it reads, where it looks for skills, and how it asks for approval before a shell command.
2. If it reads `AGENTS.md`, it needs nothing more for instructions. Otherwise add its own file containing only a pointer to `AGENTS.md`.
3. If the user requested approval and it has a way to require approval per command, add a requested project-level rule for `git commit`, `git push` and pull or merge request commands. The plugin's `templates/approval-gate.mjs`, in the folder next to `scripts/`, can be adapted for agents whose hooks pass the command as JSON.
4. If it has no such mechanism, tell the user plainly: for that agent the approval rule is only an instruction in `AGENTS.md`, and they should keep its own command approval turned on.
