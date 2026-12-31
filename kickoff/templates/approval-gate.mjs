// SPDX-License-Identifier: 0BSD
//
// Pre-tool hook: commits, pushes and pull/merge requests need the user's approval.
//
// Works for Claude Code (tool_name / tool_input) and GitHub Copilot (toolName / toolArgs).
// It answers "ask" for a gated action and stays silent for everything else, so the
// agent's normal permission flow applies.
//
// It matches on the command text, so it can prompt when a command only mentions a gated
// action (for example `grep "git push" notes.md`). That is deliberate: looking inside
// quotes is what catches `bash -c "git push"`. It cannot see inside script files.

import { readFileSync } from "node:fs";

const enabled = new Set(["commit", "push", "pr", "merge", "rebase"]);

function selected(action) {
  if (action === "git rebase") return enabled.has("rebase");
  if (action === "git merge") return enabled.has("merge");
  if (/^(git (push|send-pack)|push_files|\w+ repo create)/.test(action)) return enabled.has("push");
  if (/ api /.test(action)) return enabled.size > 0;
  if (/pull_request|merge_request| (pr|mr) /.test(action)) return enabled.has("pr");
  return enabled.has("commit");
}

const GIT_ACTIONS = new Set([
  "commit", "push", "merge", "rebase", "cherry-pick", "revert", "am", "commit-tree", "subtree", "send-pack",
]);
const GIT_OPTIONS_WITH_VALUE = new Set([
  "-C", "-c", "--git-dir", "--work-tree", "--namespace", "--exec-path", "--config-env",
]);
const HOST_OPTIONS_WITH_VALUE = new Set(["-R", "--repo", "--hostname"]);

// Everything under `gh pr` / `glab mr` is gated except these read-only or local actions.
const READ_ONLY_PR_ACTIONS = new Set(["list", "view", "status", "diff", "checks", "checkout", "issues"]);

const WORD = /(?:"[^"]*"|'[^']*'|[^\s"'])+/y;

/** Words that follow a program name, with options (and their values) removed. */
function positionalWords(text, optionsWithValue, count) {
  const words = [];
  let position = 0;
  while (words.length < count) {
    while (/\s/.test(text[position] ?? "")) position++;
    WORD.lastIndex = position;
    const match = WORD.exec(text);
    if (!match) break;
    position = WORD.lastIndex;
    const word = match[0];
    if (optionsWithValue.has(word)) {
      while (/\s/.test(text[position] ?? "")) position++;
      WORD.lastIndex = position;
      if (!WORD.exec(text)) break;
      position = WORD.lastIndex;
    } else if (!word.startsWith("-")) {
      words.push(word.replace(/^["']/, "").match(/^[\w-]*/)[0].toLowerCase());
      if (/[;&|)]/.test(word)) break;
    }
  }
  return words;
}

export function gatedActionsInCommand(command) {
  const text = command.replace(/[\\`]\r?\n/g, " ");
  const found = new Set();
  for (const match of text.matchAll(/(?<![\w.-])(git|gh|glab)(?:\.exe)?["']?(?=\s)/gi)) {
    const program = match[1].toLowerCase();
    const rest = text.slice(match.index + match[0].length);
    if (program === "git") {
      const [action] = positionalWords(rest, GIT_OPTIONS_WITH_VALUE, 1);
      if (GIT_ACTIONS.has(action)) found.add(`git ${action}`);
      continue;
    }
    const [area, action] = positionalWords(rest, HOST_OPTIONS_WITH_VALUE, 2);
    if ((area === "pr" || area === "mr") && action && !READ_ONLY_PR_ACTIONS.has(action)) {
      found.add(`${program} ${area} ${action}`);
    } else if (area === "repo" && action === "create") {
      found.add(`${program} repo create`);
    } else if (area === "api" && /\s(?:-X|--method|-f|-F|--field|--raw-field|--input)\b/.test(rest)) {
      found.add(`${program} api (write)`);
    }
  }
  return [...found].filter(selected);
}

export function gatedActions(toolName, input) {
  const connector = /^mcp__.+__(.+)$/.exec(toolName ?? "")?.[1];
  if (connector && /pull_request|merge_request|push_files|create_or_update_file|delete_file|commit/.test(connector)) {
    return /^(get|list|search|read)_|_read$/.test(connector) ? [] : [connector].filter(selected);
  }
  const command = typeof input?.command === "string" ? input.command : JSON.stringify(input ?? "");
  return gatedActionsInCommand(command);
}

function main() {
  let payload;
  let actions;
  try {
    payload = JSON.parse(readFileSync(0, "utf8"));
    let input = payload.tool_input ?? payload.toolArgs;
    if (input == null || !(payload.toolName || payload.tool_name)) throw Error("Missing tool input");
    if (typeof input === "string") {
      try {
        input = JSON.parse(input);
      } catch {
        input = { command: input };
      }
    }
    actions = gatedActions(payload.tool_name ?? payload.toolName, input);
  } catch {
    actions = ["an action this check could not read"];
  }
  if (actions.length === 0) return;

  const decision = {
    permissionDecision: "ask",
    permissionDecisionReason: `Needs your approval: ${actions.join(", ")}`,
  };
  const isCopilot = payload?.toolName !== undefined;
  console.log(JSON.stringify(
    isCopilot ? decision : { hookSpecificOutput: { hookEventName: "PreToolUse", ...decision } },
  ));
}

if (process.argv[1]?.endsWith("approval-gate.mjs")) main();
