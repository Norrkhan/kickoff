---
name: setup
description: Set up a new or existing project so any coding agent (Claude Code, Codex, Copilot and others) can work in it. Interviews the user, then writes AGENTS.md, optional Git controls, and only the extra configuration the project needs. Use when the user starts a project, asks to configure an agent for a folder, asks what should go in CLAUDE.md or AGENTS.md, or wants an existing repo made agent-ready. Covers code as well as non-code work such as TTRPG session prep, research and documents.
argument-hint: "[what the project is]"
---

# Set up a project

The result should be a small set of files that the user understands and that work the same whichever agent opens the folder. Every file costs attention in every later session, so leave out anything you cannot tie to something the user said or something you found in the folder.

Locate this installed plugin from the path of this SKILL.md, two directories above its containing folder. In Claude Code use `${CLAUDE_PLUGIN_ROOT}`. In Codex resolve the absolute path from the skill location. Replace ROOT below with that directory. Run from the target folder and quote paths. Never use a project's own copy of the script unless it is the selected plugin.

Use the user's description if provided. Read personal defaults with `node "ROOT/scripts/scaffold.mjs" preferences show`. They are suggestions, never permission to write.

## 1. Look before asking

Inspect the top level and sample relevant subfolders, excluding generated trees, dependencies and secrets. Expand the search if the project looks empty. Then open the files that explain the project: README, package manifests, any agent configuration (`AGENTS.md`, `CLAUDE.md`, `.claude/`, `.agents/`, `.codex/`, `.github/`), recent Git history if applicable, and two or three samples of the actual work, such as a source file, a session note or a draft.

The samples show the format, naming and level of detail the user already works in, so use them as your defaults instead of asking. Say briefly what you worked out so the user can correct it.

Run `node "ROOT/scripts/scaffold.mjs" profile suggest "<project folder>"`. Compare the signals with the user's stated purpose. Offer matching profiles or templates as optional starting points, including local entries of kind general if requested. Never select one silently. Respect explicit selections. Read ROOT/skills/profile/SKILL.md or ROOT/skills/template/SKILL.md for the selected workflow. Continue this single interview without recursive skill invocation.

## 2. Interview

Read `ROOT/skills/setup/references/project-types.md` for the questions that matter for this kind of project.

Ask at most four questions per message, then wait for the answers. Each question asks one thing: a numbered item with sub-questions is several questions, and long lists get rushed answers. Give your best guess as the default for each. Start with whatever would change the setup most, usually how work gets checked and what agents must not do, and let the answers decide the next round. Two or three rounds are usually enough. Where a default is safe, state it as an assumption instead of asking. Stop once you can fill in the AGENTS.md template without inventing anything, and do not recommend configuration until then.

Whatever the project type, you need to know:

- **Purpose and audience.** What it produces and who uses the result.
- **How work gets checked.** The commands or the review that tell an agent its work is right. This improves results more than anything else in the setup, so press for something concrete.
- **Boundaries.** What an agent should never change, reveal or make up.
- **Repeated work.** Tasks the user already does over and over. These are the only good candidates for skills.
- **Agents.** Which ones they use here. Use saved choices as a starting point and confirm the agents to configure.
- **Git.** Offer saved settings, custom Git controls, leave existing Git untouched, or work without Git. Default to leaving Git alone unless the user opted in. For Git setup read ROOT/skills/git/SKILL.md and reuse its choices, verification and safeguards in this same proposal. Preserve existing project conventions. Never change personal defaults during setup.

## 3. Check the current docs

When configuring Git, resolve every saved `ask` choice with the user before previewing files, even if they accept the saved defaults. Follow the Git skill and carry the same per-action flags through to application. Include the resolved project policy in the proposed instructions. Skipping Git skips these questions.

Agent configuration formats change often. Before proposing a file, check the official docs for that file's format. `ROOT/skills/setup/references/agents.md` lists the pages, what each agent reads, and how to handle an agent that is not listed. Look up only what you are about to write. If the docs are unreachable, use the reference file and tell the user those details were not rechecked.

## 4. Propose, then wait

Run the scaffold script in dry-run mode to see what it would create or merge:

```
node "ROOT/scripts/scaffold.mjs" project "<project folder>" --agents <list> --no-git --dry-run
```

For selected entries, first preview effective choices with `preferences show --template <name> --profile <name>` using only selected flags. Repeat these flags on the project preview and write. Explicit choices override a profile, which overrides a template, which overrides personal defaults. Offer any template guidance as a draft and keep it separate from handwritten additions. For agreed Git controls replace --no-git with --git and the selected options. Shared instructions live in AGENTS.md. Import them from CLAUDE.md only if using Claude.

Include .kickoff/project.json and the private history under KICKOFF_HOME (default ~/.kickoff) in the proposal. Explain that local recovery copies may contain previous settings. Only script-managed changes can be rolled back. Handwritten instructions and git init are outside recovery. For existing recorded templates use the update skill to upgrade them. Never erase a conflicting file to force installation.

Then show the user, in one message:

- the full draft of `AGENTS.md`, following `ROOT/skills/setup/references/agents-md.md`
- the other files, one line each on what they do
- any optional piece you recommend, with the user's own words or the finding that justifies it. Read `ROOT/skills/setup/references/optional-pieces.md` before recommending an output style, skill, subagent, MCP server or handoff file. Recommending none is a normal outcome.
- anything the script marked `differs`, and how you suggest resolving it

Write nothing until the user agrees. In an existing project, never replace a file's content without showing the change first.

## 5. Write and verify

1. Initialize Git only if explicitly agreed. Repeat the preview command without --dry-run.
2. Write the agreed instructions and optional pieces. Omit Git guidance unless requested. Preserve existing instructions.
3. Check paths, run safe project checks, report failures and propose corrections. Never run publishing or destructive commands as checks.
4. Only for opted-in Git, follow the verification steps in the Git skill. Offer a first commit only on request, show exactly what it includes and wait for separate approval. Otherwise leave the index alone.
