---
name: git
description: Configure, inspect or disable Kickoff Git controls in one project. Use for explicit requests about Kickoff Git policy, commit conventions or approval settings. Never invoke for ordinary Git operations.
disable-model-invocation: true
---

# Project Git controls

Locate this installed plugin from the path of this SKILL.md, two directories above its containing folder. In Claude Code use `${CLAUDE_PLUGIN_ROOT}`. In Codex resolve the absolute path from the skill location. Replace ROOT below with that directory. Run from the target folder and quote paths. Never use a project's own copy of the script unless it is the selected plugin.

Read `node "ROOT/scripts/scaffold.mjs" preferences show`, the target's instructions, existing settings and hooks. Check the repository root and effective core.hooksPath. Preserve conventions and do not change a parent repository. For inspection or disabling, follow ROOT/skills/git/controls.md and stop.

Offer the user's saved choices or customize these independently. Discuss only unresolved choices.

If a profile or template was selected, include --profile <name> or --template <name> on preferences show, the Git preview and application. Use the resulting effective choices in the interview. Never select a profile implicitly or replace a project's recorded policy during maintenance.

For each approval marked `ask`, ask whether that action should require approval in this project, then wait. For example, “Should agents ask before each commit in this project?” Explain that the commit group also covers cherry-pick, revert, am, commit-tree and subtree. Use `--approval commit=always` for yes or `--approval commit=never` for no, replacing commit with the relevant action. Repeat those flags for both preview and application. Preserve every other saved group. Never infer a decision from silence or change personal defaults. If existing controls conflict, explain which remain active and offer the guided change process. Skip these questions for inspection, removal or a project without Git controls.

- Agents with --agents claude,codex,copilot or a subset.
- Repository setup. Offer git init in a new folder separately. Use --ignore or --no-ignore for Git ignore entries. Commit checks need their own LF setting.
- Commit conventions. Use --format for Conventional Commits or --no-format for no commit hook. With format choose --types feat,fix,... and --single-line or --multiline. Choose --keep-attribution to allow co-author trailers and preserve Claude attribution, or --no-attribution to suppress Claude attribution and reject co-authors when checking messages.
- Approvals. Only for an explicit complete replacement use --approvals all, none or a comma-separated subset of commit,push,pr,merge,rebase. Explain the related commands and coverage in ROOT/README.md. For approvals alone use --no-format --no-ignore --keep-attribution. Inspect existing global protections and explain that they continue to apply.

Include .kickoff/project.json and the private history under KICKOFF_HOME (default ~/.kickoff) in the proposal. Explain that local recovery copies may contain previous settings. Only script-managed changes can be rolled back. Handwritten instructions and git init are outside recovery. For existing recorded templates use the update skill to upgrade them. Never erase a conflicting file to force installation.

Consult the agent docs in ROOT/skills/setup/references/agents.md. Preview `node "ROOT/scripts/scaffold.mjs" git "<folder>" <options> --dry-run`. During setup use the combined project command instead. Show every change and conflict, including any proposed changes to existing written instructions. No interview about unrelated project details. Wait for agreement before initialization, edits or repeating without --dry-run. Never enable an unreviewed existing hook.

Verify by repeating the preview. If a Kickoff commit check is installed and trusted, run `node "ROOT/scripts/scaffold.mjs" verify "<folder>"`. Explain the clone step only if applicable. When staging is explicitly requested, use git add --chmod=+x for the commit-msg hook. Do not commit or push without separate permission. Report any approval behavior not tested with live agents.
