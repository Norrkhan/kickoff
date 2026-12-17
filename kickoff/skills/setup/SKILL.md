---
name: setup
description: Set up a new or existing project so any coding agent (Claude Code, Codex, Copilot and others) can work in it. Interviews the user, then writes AGENTS.md, commit and approval rules, and only the extra configuration the project needs. Use when the user starts a project, asks to configure an agent for a folder, asks what should go in CLAUDE.md or AGENTS.md, or wants an existing repo made agent-ready. Covers code as well as non-code work such as TTRPG session prep, research and documents.
argument-hint: "[what the project is]"
---

# Set up a project

The result should be a small set of files that the user understands and that work the same whichever agent opens the folder. Every file costs attention in every later session, so leave out anything you cannot tie to something the user said or something you found in the folder.

The user's description, if given: $ARGUMENTS

## 1. Look before asking

List every file, including those in subfolders, before saying anything about what the folder holds. A listing of the top level alone makes full folders look empty. Skip dependency and build folders. Then open the files that explain the project: README, package manifests, any agent configuration (`AGENTS.md`, `CLAUDE.md`, `.claude/`, `.agents/`, `.codex/`, `.github/`), recent git history, and two or three samples of the actual work, such as a source file, a session note or a draft.

The samples show the format, naming and level of detail the user already works in, so use them as your defaults instead of asking. Say briefly what you worked out so the user can correct it.

## 2. Interview

Read `${CLAUDE_PLUGIN_ROOT}/skills/setup/references/project-types.md` for the questions that matter for this kind of project.

Ask at most four questions per message, then wait for the answers. Each question asks one thing: a numbered item with sub-questions is several questions, and long lists get rushed answers. Give your best guess as the default for each. Start with whatever would change the setup most, usually how work gets checked and what agents must not do, and let the answers decide the next round. Two or three rounds are usually enough. Where a default is safe, state it as an assumption instead of asking. Stop once you can fill in the AGENTS.md template without inventing anything, and do not recommend configuration until then.

Whatever the project type, you need to know:

- **Purpose and audience.** What it produces and who uses the result.
- **How work gets checked.** The commands or the review that tell an agent its work is right. This improves results more than anything else in the setup, so press for something concrete.
- **Boundaries.** What an agent should never change, reveal or make up.
- **Repeated work.** Tasks the user already does over and over. These are the only good candidates for skills.
- **Agents.** Which ones they use here. Set up Claude, Codex and Copilot unless they say otherwise.
- **Exceptions to the standard rules** in the next section. Mention the rules once and ask whether any should differ here.

## Standard rules

These apply to every project unless the user says otherwise for this one:

1. Commits use Conventional Commits, on a single line, with no co-author trailer.
2. The user approves every commit, push, and pull or merge request beforehand.
3. The project works with other agents, so shared instructions live in `AGENTS.md` and nothing important exists only in one agent's own format.
4. The project uses git, whether or not it contains code. Suggest `git init` if there is no repository.

## 3. Check the current docs

Agent configuration formats change often. Before proposing a file, check the official docs for that file's format. `${CLAUDE_PLUGIN_ROOT}/skills/setup/references/agents.md` lists the pages, what each agent reads, and how to handle an agent that is not listed. Look up only what you are about to write. If the docs are unreachable, use the reference file and tell the user those details were not rechecked.

## 4. Propose, then wait

Run the scaffold script in dry-run mode to see what it would create or merge:

```
node "${CLAUDE_PLUGIN_ROOT}/scripts/scaffold.mjs" project "<project folder>" --dry-run
```

Options: `--agents claude,codex,copilot`, `--types feat,fix,...` for the allowed commit types, `--no-format` if this project does not use the commit format, `--keep-attribution` if co-author lines are wanted.

Then show the user, in one message:

- the full draft of `AGENTS.md`, following `${CLAUDE_PLUGIN_ROOT}/skills/setup/references/agents-md.md`
- the other files, one line each on what they do
- any optional piece you recommend, with the user's own words or the finding that justifies it. Read `${CLAUDE_PLUGIN_ROOT}/skills/setup/references/optional-pieces.md` before recommending an output style, skill, subagent, MCP server or handoff file. Recommending none is a normal outcome.
- anything the script marked `differs`, and how you suggest resolving it

Write nothing until the user agrees. In an existing project, never replace a file's content without showing the change first.

## 5. Write and verify

1. Run `git init` if agreed, then the scaffold script without `--dry-run`.
2. Write `AGENTS.md` and any agreed optional pieces.
3. Check that it works, and report what you saw:
   - Try the commit check: `node "${CLAUDE_PLUGIN_ROOT}/scripts/scaffold.mjs" verify "<project folder>"`.
   - Run each command listed in `AGENTS.md`. Remove or fix any that fail.
   - Check that every path mentioned in `AGENTS.md` exists.
4. Say what you could not check. Approval prompts in Codex and Copilot only show up when those agents run, so suggest the user asks each one to make a trivial commit once.

## 6. Offer the first commit

Stage the new files by name, using `git add --chmod=+x .githooks/commit-msg` so the check also runs on macOS and Linux. Show the file list and a message such as `chore: set up project for coding agents`, and commit only when the user approves.

Finish by telling the user the one thing each new clone needs: `git config core.hooksPath .githooks`.
