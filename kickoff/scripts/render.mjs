// SPDX-License-Identifier: GPL-3.0-or-later
import { readFileSync } from "node:fs";
import { actions } from "./preferences.mjs";

export const version = JSON.parse(readFileSync(new URL("../.claude-plugin/plugin.json", import.meta.url))).version;
const template = name => readFileSync(new URL("../templates/" + name, import.meta.url), "utf8").replace(/\r\n/g, "\n");

const GIT_ACTIONS = {
  commit: ["commit", "cherry-pick", "revert", "am", "commit-tree", "subtree"],
  push: ["push", "send-pack"], merge: ["merge"], rebase: ["rebase"], pr: [],
};

export const gitCommands = options => options.approvals.flatMap(key => GIT_ACTIONS[key]);

export function copilotHook(scriptPath) {
  const hook = { type: "command", command: `node "${scriptPath}"`, timeoutSec: 15 };
  return `${JSON.stringify({ version: 1, hooks: { preToolUse: [hook] } }, null, 2)}\n`;
}

export function approvalRules(options) {
  const gitActions = gitCommands(options);
  const [base, gitPart, prPart] = template("approval.rules").split(/^# group (?:options|pr)\n/m);
  const header = base.slice(0, base.indexOf("prefix_rule"));
  return (gitActions.length ? base.replace("{{GIT_ACTIONS}}", JSON.stringify(gitActions)) +
    (options.approvals.length === actions.length ? gitPart : "") : header) +
    (options.approvals.includes("pr") ? prPart : "");
}

export function approvalGate(options) {
  const source = template("approval-gate.mjs");
  const marker = /^const enabled = new Set\(.*\);$/m;
  if (!marker.test(source)) throw Error("Missing approval selection in template");
  return source.replace(marker, "const enabled = new Set(" + JSON.stringify(options.approvals) + ");");
}

export function commitHook(options) {
  return template("commit-msg").replace("{{TYPES}}", options.types.join("|"))
    .replace("{{SINGLE_LINE}}", options.singleLine ? "yes" : "no")
    .replace("{{COAUTHORS}}", options.keepAttribution ? "yes" : "no");
}

export const generators = {
  ".githooks/commit-msg": commitHook,
  ".codex/rules/approval.rules": approvalRules,
  ".claude/hooks/approval-gate.mjs": approvalGate,
  ".github/hooks/approval-gate.mjs": approvalGate,
  ".github/hooks/approval-gate.json": () => copilotHook(".github/hooks/approval-gate.mjs"),
  "CLAUDE.md": () => "@AGENTS.md\n",
};
