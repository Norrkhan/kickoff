# Questions by project type

Pick the closest section, and combine sections for mixed projects. Skip anything the folder already answers.

## Code

Ask about:
- Install, run, test, lint and build commands, including how to run a single test
- Anything surprising: generated files, required services, environment variables, parts that look wrong but are deliberate
- Where the code runs and what breaks if it is wrong
- Branch and release habits

Done means: the relevant tests and linter pass, and the change was run where that is practical.

Leave out what an agent can read from the code, such as directory listings, dependency lists and standard language style.

## TTRPG session preparation

Ask about:
- System and edition, and which books or house rules are in use
- Campaign or one-shot, the players and characters, how often they play
- What the GM actually uses at the table: bullet notes, full prose, stat blocks, handouts, a virtual tabletop
- Where established facts live, and how to tell them apart from ideas that have not come up in play
- What players may see. If any files are shared with them, keep GM secrets in a separate folder and say so in `AGENTS.md`
- Tone, themes, and topics the table has agreed to avoid

Done means: names, dates and events match the established notes; rules references name the book and page or are marked as unchecked; player-facing files contain no secrets; the notes can be used at the table in the format the GM chose.

Useful boundaries: ask before making a new fact canon, do not invent official rules text, and leave decisions for player characters to the players.

Commit types to offer: `session`, `lore`, `npc`, `rules`, `docs`, `fix`, `chore`.

## Research

Ask about:
- The question being answered, and what the answer will be used for
- Which sources count, which do not, and how recent they must be
- Citation style and where sources are stored
- How to mark uncertainty and conflicting evidence

Done means: every claim has a source that was actually opened; quotes match the source; inference is labelled as inference; open questions are listed.

Useful boundaries: never invent a citation, keep source notes separate from conclusions, and do not edit raw data.

Commit types to offer: `source`, `notes`, `analysis`, `draft`, `docs`, `fix`, `chore`.

## General documents

Ask about:
- Who reads it and what they should do afterwards
- Tone, length, language, and any template or style guide
- Final format (Markdown, Word, PDF) and who produces it
- Where the facts come from, and who reviews the document

Done means: it follows the template, facts match their source, placeholders are gone, and the final format opens correctly.

Git shows no readable changes for Word or PDF files. Suggest keeping the source in Markdown where possible, and exporting.

Commit types to offer: `draft`, `edit`, `docs`, `fix`, `chore`.

## Anything else

Ask what a finished piece of work looks like, what the last one that went badly got wrong, and who notices when it is wrong. Those answers give you the definition of done and the boundaries.
