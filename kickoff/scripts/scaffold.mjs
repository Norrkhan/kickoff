// SPDX-License-Identifier: GPL-3.0-or-later
//
// Writes the enforcement files that are the same in every project, so they are copied
// rather than rewritten by a model each time.
//
//   node scaffold.mjs project <dir> [options]   files inside one project
//   node scaffold.mjs machine [options]         the approval rule in your user-level config
//   node scaffold.mjs verify <dir>              try sample messages against the commit check
//
// Options:
//   --dry-run              report what would change and write nothing
//   --agents a,b           claude, codex, copilot (default: all three)
//   --types a,b            allowed commit types (default: the usual Conventional Commits set)
//   --no-format            skip the commit message check
//   --keep-attribution     leave Claude's commit and PR attribution on
//
// Existing files are never overwritten. JSON settings are merged; anything else that
// already exists with different content is reported as "differs" and left alone.

import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { homedir, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const TEMPLATES = join(dirname(fileURLToPath(import.meta.url)), "..", "templates");
const DEFAULT_TYPES = ["feat", "fix", "docs", "style", "refactor", "perf", "test", "build", "ci", "chore", "revert"];
const KNOWN_AGENTS = ["claude", "codex", "copilot"];

const ASK_PATTERNS = [
  "git commit *", "git * commit *", "git push *", "git * push *",
  "git merge *", "git rebase *", "git cherry-pick *", "git revert *",
  "gh pr create *", "gh pr merge *", "glab mr create *", "glab mr merge *",
];
const ASK_RULES = ["Bash", "PowerShell"].flatMap((tool) => ASK_PATTERNS.map((pattern) => `${tool}(${pattern})`));
const SECRET_RULES = ["Read(./.env)", "Read(./.env.local)", "Read(./.env.production)", "Read(./secrets/**)"];
const NO_ATTRIBUTION = { commit: "", pr: "", sessionUrl: false };

function fail(message) {
  console.error(message);
  process.exit(2);
}

function parseArguments(argv) {
  const options = { agents: KNOWN_AGENTS, types: DEFAULT_TYPES, dryRun: false, format: true, keepAttribution: false };
  const positional = [];
  const list = (value, flag) => value?.split(",").map((item) => item.trim()).filter(Boolean) ?? fail(`${flag} needs a value`);
  for (let i = 0; i < argv.length; i++) {
    const argument = argv[i];
    if (argument === "--dry-run") options.dryRun = true;
    else if (argument === "--no-format") options.format = false;
    else if (argument === "--keep-attribution") options.keepAttribution = true;
    else if (argument === "--agents") options.agents = list(argv[++i], argument);
    else if (argument === "--types") options.types = list(argv[++i], argument);
    else if (argument.startsWith("--")) fail(`Unknown option: ${argument}`);
    else positional.push(argument);
  }
  const unknown = options.agents.filter((agent) => !KNOWN_AGENTS.includes(agent));
  if (unknown.length) fail(`No template for: ${unknown.join(", ")}. Known agents: ${KNOWN_AGENTS.join(", ")}`);
  const badType = options.types.find((type) => !/^[a-z][a-z0-9-]*$/.test(type));
  if (badType) fail(`Commit types are lowercase letters, digits and hyphens: ${badType}`);
  return { options, positional };
}

const { options, positional } = parseArguments(process.argv.slice(2));
const results = [];
const report = (status, path, note = "") => results.push({ status, path, note });
const template = (name) => readFileSync(join(TEMPLATES, name), "utf8").replace(/\r\n/g, "\n");

function write(path, content) {
  if (options.dryRun) return;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

function placeFile(root, name, content, { executable = false } = {}) {
  const path = join(root, name);
  if (!existsSync(path)) {
    write(path, content);
    if (executable && !options.dryRun) chmodSync(path, 0o755);
    report("create", name);
  } else if (readFileSync(path, "utf8").replace(/\r\n/g, "\n") === content) {
    report("ok", name);
  } else {
    report("differs", name, "left alone; compare with the plugin's template");
  }
}

function addLines(root, name, lines) {
  const path = join(root, name);
  const current = existsSync(path) ? readFileSync(path, "utf8") : "";
  const present = new Set(current.split(/\r?\n/).map((line) => line.trim()));
  const missing = lines.filter((line) => !present.has(line));
  if (missing.length === 0) return report("ok", name);
  const separator = current && !current.endsWith("\n") ? "\n" : "";
  write(path, `${current}${separator}${missing.join("\n")}\n`);
  report(current ? "merge" : "create", name, `adds ${missing.join(", ")}`);
}

function mergeClaudeSettings(root, name, { ask, deny = [], backup = false }) {
  const path = join(root, name);
  const original = existsSync(path) ? readFileSync(path, "utf8") : undefined;
  let settings;
  try {
    settings = original?.trim() ? JSON.parse(original) : {};
  } catch {
    return report("differs", name, "not valid JSON; left alone");
  }
  const notes = [];
  const permissions = (settings.permissions ??= {});
  for (const [kind, rules] of [["ask", ask], ["deny", deny]]) {
    const missing = rules.filter((rule) => !permissions[kind]?.includes(rule));
    if (missing.length === 0) continue;
    permissions[kind] = [...(permissions[kind] ?? []), ...missing];
    notes.push(kind === "ask" ? "asks before commits, pushes and PRs" : "blocks reading .env and secrets/");
  }
  if (!options.keepAttribution) {
    if (settings.attribution === undefined) {
      settings.attribution = NO_ATTRIBUTION;
      notes.push("turns attribution off");
    } else if (settings.attribution !== false && (settings.attribution.commit !== "" || settings.attribution.pr !== "")) {
      report("differs", name, "attribution is already customised; left alone");
    }
  }
  if (notes.length === 0) return report("ok", name);
  if (backup && original !== undefined) write(`${path}.before-kickoff`, original);
  write(path, `${JSON.stringify(settings, null, 2)}\n`);
  report(original === undefined ? "create" : "merge", name, notes.join(", "));
}

function git(root, ...args) {
  try {
    return execFileSync("git", ["-C", root, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return undefined;
  }
}

/** Point git at .githooks, unless that would switch off hooks the project already uses. */
function enableCommitCheck(root) {
  const label = "git config core.hooksPath";
  if (git(root, "rev-parse", "--git-dir") === undefined) {
    return report("todo", label, "not a git repository yet; run git init, then run this again");
  }
  const current = git(root, "config", "--get", "core.hooksPath");
  if (current === ".githooks") return report("ok", label);
  if (current) return report("differs", label, `already set to ${current}; call .githooks/commit-msg from there`);
  const hooksDir = resolve(root, git(root, "rev-parse", "--git-path", "hooks"));
  const existing = existsSync(hooksDir) ? readdirSync(hooksDir).filter((file) => !file.endsWith(".sample")) : [];
  if (existing.length) {
    return report("differs", label, `.git/hooks already has ${existing.join(", ")}, which this setting would switch off`);
  }
  if (!options.dryRun) git(root, "config", "core.hooksPath", ".githooks");
  report("create", label, "set to .githooks for this clone");
}

function copilotHook(scriptPath) {
  const hook = { type: "command", command: `node "${scriptPath}"`, timeoutSec: 15 };
  return `${JSON.stringify({ version: 1, hooks: { preToolUse: [hook] } }, null, 2)}\n`;
}

function scaffoldProject(root) {
  if (!existsSync(root)) fail(`No such folder: ${root}`);
  addLines(root, ".gitignore", [".env", ".env.*", "!.env.example", ".claude/settings.local.json", "CLAUDE.local.md"]);
  if (options.format) {
    placeFile(root, ".githooks/commit-msg", template("commit-msg").replace("{{TYPES}}", options.types.join("|")), { executable: true });
    addLines(root, ".gitattributes", [".githooks/* text eol=lf"]);
    enableCommitCheck(root);
  }
  if (options.agents.includes("claude")) {
    mergeClaudeSettings(root, ".claude/settings.json", { ask: ASK_RULES, deny: SECRET_RULES });
    const claudeFile = ["CLAUDE.md", ".claude/CLAUDE.md"].find((name) => existsSync(join(root, name)));
    if (!claudeFile) placeFile(root, "CLAUDE.md", "@AGENTS.md\n");
    else if (/^@(\.\.\/|\.\/)?AGENTS\.md\s*$/m.test(readFileSync(join(root, claudeFile), "utf8"))) report("ok", claudeFile);
    else report("differs", claudeFile, "does not import AGENTS.md; move the shared parts there and import it");
  }
  if (options.agents.includes("codex")) placeFile(root, ".codex/rules/approval.rules", template("approval.rules"));
  if (options.agents.includes("copilot")) {
    placeFile(root, ".github/hooks/approval-gate.mjs", template("approval-gate.mjs"));
    placeFile(root, ".github/hooks/approval-gate.json", copilotHook(".github/hooks/approval-gate.mjs"));
  }
  if (existsSync(join(root, "AGENTS.md"))) report("ok", "AGENTS.md", "exists; contents not checked");
  else report("todo", "AGENTS.md", "write this from the interview");
}

function scaffoldMachine() {
  if (options.agents.includes("claude")) {
    const root = process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), ".claude");
    mergeClaudeSettings(root, "settings.json", { ask: ASK_RULES, backup: true });
  }
  if (options.agents.includes("codex")) {
    const root = process.env.CODEX_HOME ?? join(homedir(), ".codex");
    placeFile(root, "rules/kickoff-approval.rules", template("approval.rules"));
  }
  if (options.agents.includes("copilot")) {
    const root = process.env.COPILOT_HOME ?? join(homedir(), ".copilot");
    placeFile(root, "hooks/approval-gate.mjs", template("approval-gate.mjs"));
    placeFile(root, "hooks/approval-gate.json", copilotHook(join(root, "hooks", "approval-gate.mjs").replaceAll("\\", "/")));
  }
}

/** Runs the hook the way git would, so this also proves that core.hooksPath is set. */
function verifyCommitCheck(root) {
  const hook = join(root, ".githooks", "commit-msg");
  const type = existsSync(hook) && /^types='([^'|]+)/m.exec(readFileSync(hook, "utf8"))?.[1];
  if (!type) fail("No commit check from this plugin in .githooks/commit-msg");
  const folder = mkdtempSync(join(tmpdir(), "kickoff-"));
  const samples = [
    ["accepts a valid message", `${type}: try the check`, true],
    ["rejects free text", "try the check", false],
    ["rejects a message body", `${type}: try the check\n\nMore detail`, false],
    ["rejects a co-author", `${type}: try the check\n\nCo-authored-by: A <a@example.com>`, false],
  ];
  for (const [name, message, expected] of samples) {
    const file = join(folder, "message");
    writeFileSync(file, `${message}\n`);
    const accepted = git(root, "hook", "run", "commit-msg", "--", file) !== undefined;
    report(accepted === expected ? "ok" : "FAILED", name);
  }
  rmSync(folder, { recursive: true, force: true });
  if (results.some(({ status }) => status === "FAILED")) process.exitCode = 1;
}

const [scope, target] = positional;
if (scope === "project" && target) scaffoldProject(resolve(target));
else if (scope === "machine" && !target) scaffoldMachine();
else if (scope === "verify" && target) verifyCommitCheck(resolve(target));
else fail("Usage: scaffold.mjs project <dir> [options] | machine [options] | verify <dir>");

console.log(options.dryRun ? "Dry run, nothing written:" : "Done:");
for (const { status, path, note } of results) console.log(`  ${status.padEnd(8)} ${path}${note ? `  (${note})` : ""}`);
