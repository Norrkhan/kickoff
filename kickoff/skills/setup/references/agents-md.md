# Writing AGENTS.md

`AGENTS.md` holds everything an agent needs in every session. Keep it under 200 lines, and for most projects well under 100. Codex stops adding instruction files once they total 32 KiB.

Include a line only if an agent would get something wrong without it. Write facts and instructions that can be checked: "Run `npm test -- path/to/file` for one test" rather than "test your changes properly". Give the reason when a rule looks odd, so an agent can judge cases the rule did not foresee.

Codex's docs mention no `@file` import syntax, so do not rely on imports in `AGENTS.md`. Point to other files in plain words: "Read `docs/style.md` before writing prose".

## Template

Drop any section with nothing specific to say.

```markdown
# <Project name>

<One or two sentences: what this is, who it is for, what it produces.>

## Layout

<Only folders whose purpose is not obvious from the name.>

## Working here

<Commands, conventions and facts an agent cannot work out alone.>

## Checking your work

<The commands to run, or the checklist to go through, before calling anything finished.>

## Boundaries

<What never to change, reveal or invent, and what to ask about first.>
- Do not read or print secrets such as `.env` files.

## Git (only when agreed)

- Get the user's approval before every commit, push, and pull or merge request. First show what will be included and the exact message or description. If your tool shows its own approval prompt for the command, that prompt is the approval; otherwise ask in chat and wait for a yes. Each approval covers one action.
- Commit messages are a single line in Conventional Commits format: `type(scope): summary`. Mark breaking changes with `!`. No body, footers or co-author trailers.
- Allowed types: <types>.
- In a new clone, run `git config core.hooksPath .githooks` once so the commit message check runs.
```

Omit the Git section by default. Include only selected actions and the actual message policy. Mention the clone step only when using the Kickoff commit hook. Never replace a custom hooks path.

## CLAUDE.md

Claude Code reads `CLAUDE.md`, which needs only this line, and the scaffold script creates it:

```markdown
@AGENTS.md
```

Add lines below the import only for things that make no sense to another agent. Use the import rather than a symlink, because git on Windows usually checks symlinks out as plain text files.
