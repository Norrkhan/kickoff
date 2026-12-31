# Inspect, change or remove controls

Use the installed plugin's README and templates as references. Inspect only the requested scope. Report what is active, missing, customized or uncertain. A dry run describes additions, never removals. Personal defaults do not prove which files Kickoff installed.

- Claude. Inspect permissions.ask and hooks.PreToolUse in project .claude/settings.json or user settings.json. Compare the node hook entry and its referenced hooks/approval-gate.mjs with the template. Preserve unrelated matchers, hooks, permissions and secret protections. Restore attribution only if the previous value is known and the user requests it. A settings.json.before-kickoff backup may be older than other changes. Never restore it wholesale.
- Codex. Compare project .codex/rules/approval.rules or user rules/kickoff-approval.rules with the generated prefix rules.
- Copilot. Inspect project .github/hooks or user hooks for approval-gate.json and approval-gate.mjs. Check the command path before attributing a file to Kickoff.
- Project only. Inspect .githooks/commit-msg and the effective Git hooks path, other hooks, .gitattributes and .gitignore. Check written policy in AGENTS.md. Do not remove shared ignore entries or disable other hooks. Unset the local core.hooksPath only if Kickoff set it and nothing else depends on it. Check which hooks that would reactivate.
- Resolve user directories with CLAUDE_CONFIG_DIR, CODEX_HOME and COPILOT_HOME, defaulting to ~/.claude, ~/.codex and ~/.copilot.

For status, stop after reporting. For removal or replacement, show an exact proposed diff first. Ask about ambiguous ownership. Leave customized and unrelated content intact. Wait for explicit approval, then remove only confirmed entries and unreferenced Kickoff files. For changed policies, preview and install the new selection using the same scope. Reinspect files and report remaining protections including other scopes. Never delete repositories or reset personal preferences as part of disabling controls.
