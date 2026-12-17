# Optional pieces

Each of these needs a reason from the interview. If you are unsure, leave it out and mention that it can be added later.

## Skill

Worth it when the user already repeats a multi-step task, or a procedure is too long for `AGENTS.md` and only matters sometimes. A single fact or rule belongs in `AGENTS.md`.

Keep one real copy where Codex and Copilot look, and a pointer for Claude, so there is only one place to edit.

`.agents/skills/<name>/SKILL.md` holds the real skill. Use only `name` and `description` in the frontmatter so every agent accepts it:

```markdown
---
name: <name>
description: <what it does, and when to use it, in words the user would say>
---

<instructions>
```

`.claude/skills/<name>/SKILL.md` has the same name and description, and this body:

```markdown
Read `.agents/skills/<name>/SKILL.md` in the project root and follow it.
```

Some Copilot products read both folders and may list the skill twice. This is harmless.

## Output style

Only Claude reads these. Worth it when the project calls for a different role or voice in every reply, which is more common in writing, research and game prep than in code. Project rules still belong in `AGENTS.md`, where every agent sees them.

Put it in `.claude/output-styles/<name>.md`:

```markdown
---
name: <Name>
description: <one line>
keep-coding-instructions: <true for code projects, false otherwise>
---

<how to respond: role, format, length, tone>
```

To turn it on for everyone who opens the project, set `"outputStyle": "<Name>"` in `.claude/settings.json`. The value must match the name exactly, including case.

## Subagent

Worth it when a recurring side task produces a lot of output the user does not need to see, or needs tighter tool limits than the main session. Each agent uses a different format, so a subagent works in only one of them. Prefer a skill, and have the subagent read that skill if one is still justified.

## MCP server

Worth it when the work depends on a system the agent cannot otherwise reach. Each agent has its own configuration file. Never put tokens in the repository; refer to environment variables.

## Handoff file

Agents do not share memory or chat history. If the user switches agents in the middle of a task, add `docs/STATUS.md` with the current goal, what is done, what is next, and decisions with their reasons. Add a line to `AGENTS.md` telling agents to read it at the start and update it before stopping. Skip it if each task is finished in one session, since a stale status file misleads.

## Path-specific rules

Claude supports `.claude/rules/*.md` with `paths`, and Copilot supports `.github/instructions/*.instructions.md` with `applyTo`. For rules that apply to one folder, a nested `AGENTS.md` in that folder is the most portable choice. Put a `CLAUDE.md` containing `@AGENTS.md` next to it.
