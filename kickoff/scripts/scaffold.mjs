// SPDX-License-Identifier: GPL-3.0-or-later
//
// See ../README.md for scopes and options. Git controls are opt-in.
import { parseArguments } from "./preferences.mjs";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { homedir, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { approvalGate, approvalRules, commitHook, copilotHook, generators, gitCommands } from "./render.mjs";
import { Project } from "./project-state.mjs";

let project;
let options, positional, guide, writeGuide;
try {
  ({ options, positional, guide, writeGuide } = parseArguments(process.argv.slice(2)));
} catch (error) {
  fail(error.message);
}
const gitActions = gitCommands(options);
const ASK_PATTERNS = gitActions.flatMap(name => [`git ${name} *`, `git * ${name} *`]);
if (options.approvals.includes("pr")) ASK_PATTERNS.push("gh pr create *", "gh pr merge *", "glab mr create *", "glab mr merge *");
const ASK_RULES = ["Bash", "PowerShell"].flatMap(tool => ASK_PATTERNS.map(pattern => `${tool}(${pattern})`));
const SECRET_RULES = ["Read(./.env)", "Read(./.env.local)", "Read(./.env.production)", "Read(./secrets/**)"];
const NO_ATTRIBUTION = { commit: "", pr: "", sessionUrl: false };

function fail(message) {
  console.error(message);
  process.exit(2);
}

const results = [];
const report = (status, path, note = "") => results.push({ status, path, note });

function write(path, content, executable) {
  if (project) return project.setup(path, content, options, executable);
  if (options.dryRun) return;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

function placeFile(root, name, content, { executable = false } = {}) {
  const path = join(root, name);
  name = path;
  if (!existsSync(path)) {
    write(path, content, executable);
    report("create", name);
  } else if (readFileSync(path, "utf8").replace(/\r\n/g, "\n") === content) {
    if (options.adopt) project.adopt(path, content, options);
    report("ok", name);
  } else {
    report("differs", name, "left alone; compare with the plugin's template");
    return false;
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

function mergeClaudeSettings(root, name, { ask, deny = [], backup = false, gate, attribution = false }) {
  const path = join(root, name);
  name = path;
  const original = existsSync(path) ? readFileSync(path, "utf8") : undefined;
  let settings;
  try {
    settings = original?.trim() ? JSON.parse(original) : {};
  } catch {
    return report("differs", name, "not valid JSON; left alone");
  }
  const record = value => value && typeof value === "object" && !Array.isArray(value);
  if (!record(settings) || (settings.permissions !== undefined && !record(settings.permissions)) ||
      ["ask", "deny"].some(key => settings.permissions?.[key] !== undefined && !Array.isArray(settings.permissions[key])) ||
      (gate && settings.hooks !== undefined && (!record(settings.hooks) ||
        (settings.hooks.PreToolUse !== undefined && !Array.isArray(settings.hooks.PreToolUse))))) {
    return report("differs", name, "unexpected settings structure; left alone");
  }
  const notes = [];
  const permissions = (settings.permissions ??= {});
  for (const [kind, rules] of [["ask", ask], ["deny", deny]]) {
    const missing = rules.filter((rule) => !permissions[kind]?.includes(rule));
    if (missing.length === 0) continue;
    permissions[kind] = [...(permissions[kind] ?? []), ...missing];
    notes.push(kind === "ask" ? "asks before " + options.approvals.join(", ") : "blocks reading .env and secrets/");
  }
  if (gate) {
    const hooks = (settings.hooks ??= {});
    const before = (hooks.PreToolUse ??= []);
    const entry = {
      matcher: "^(Bash|PowerShell|Monitor|mcp__terminal__run_in_terminal|mcp__.*(pull_request|merge_request|push_files|create_or_update_file|delete_file|commit).*)$",
      hooks: [{ type: "command", command: "node", args: [gate], timeout: 15 }],
    };
    if (!before.some(item => Array.isArray(item?.hooks) && item.hooks.some(hook => Array.isArray(hook?.args) && hook.args.includes(gate)))) {
      before.push(entry);
      notes.push("adds Kickoff approval hook");
    }
  }
  if (attribution && !options.keepAttribution) {
    if (settings.attribution === undefined) {
      settings.attribution = NO_ATTRIBUTION;
      notes.push("turns attribution off");
    } else if (settings.attribution !== false && (settings.attribution?.commit !== "" || settings.attribution?.pr !== "")) {
      report("differs", name, "attribution is already customised; left alone");
    }
  }
  if (notes.length === 0) return report("ok", name);
  if (backup && original !== undefined && !existsSync(path + ".before-kickoff")) write(`${path}.before-kickoff`, original);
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
  if (git(root, "rev-parse", "--show-prefix") !== "") return report("differs", label, "run from the repository root");
  const current = git(root, "config", "--get", "core.hooksPath");
  if (current === ".githooks") return report("ok", label);
  if (current !== undefined) return report("differs", label, `already set to ${current}; call .githooks/commit-msg from there`);
  const extra = (existsSync(join(root, ".githooks")) ? readdirSync(join(root, ".githooks")) : []).filter(file => file !== "commit-msg");
  if (extra.length) return report("differs", label, "review other .githooks files before activation");
  const hooksDir = resolve(root, git(root, "rev-parse", "--git-path", "hooks"));
  const existing = existsSync(hooksDir) ? readdirSync(hooksDir).filter((file) => !file.endsWith(".sample")) : [];
  if (existing.length) {
    return report("differs", label, `.git/hooks already has ${existing.join(", ")}, which this setting would switch off`);
  }
  if (options.adopt) return;
  project.queue(label, ".githooks");
  report("create", label, "set to .githooks for this clone");
}

function installAgentFiles(root, { machine = false, setup = false, controls = false } = {}) {
  const approvals = controls && options.approvals.length > 0;
  const gate = approvalGate(options);
  const home = (env, name) => machine ? process.env[env] || join(homedir(), name) : join(root, name);
  if (options.agents.includes("claude") && (setup || approvals || (controls && !machine && !options.keepAttribution))) {
    const dir = home("CLAUDE_CONFIG_DIR", ".claude");
    const file = "hooks/approval-gate.mjs";
    const installed = approvals && placeFile(dir, file, gate) !== false;
    mergeClaudeSettings(dir, "settings.json", {
      ask: approvals ? ASK_RULES : [], deny: setup ? SECRET_RULES : [], backup: machine,
      attribution: controls && !machine,
      gate: installed ? (machine ? join(dir, file).replaceAll("\\", "/") : "${CLAUDE_PROJECT_DIR}/.claude/" + file) : undefined,
    });
  }
  if (approvals && options.agents.includes("codex")) {
    placeFile(home("CODEX_HOME", ".codex"), machine ? "rules/kickoff-approval.rules" : "rules/approval.rules", approvalRules(options));
  }
  if (approvals && options.agents.includes("copilot")) {
    const dir = home("COPILOT_HOME", ".github");
    const file = "hooks/approval-gate.mjs";
    if (placeFile(dir, file, gate) !== false) {
      placeFile(dir, "hooks/approval-gate.json", copilotHook(machine ? join(dir, file).replaceAll("\\", "/") : ".github/" + file));
    }
  }
}

function scaffoldProject(root, setup) {
  if (!existsSync(root)) fail(`No such folder: ${root}`);
  project = new Project(root, report);
  if (options.adopt && project.original) throw Error("Metadata already exists. Use update.");
  if (options.adopt) {
    for (const [name, render] of Object.entries(generators)) {
      if (name === "CLAUDE.md" ? !setup || !options.agents.includes("claude") : !options.git) continue;
      if (name === ".githooks/commit-msg") {
        if (!options.format) continue;
      } else if (name !== "CLAUDE.md") {
        const agent = name.startsWith(".claude/") ? "claude" : name.startsWith(".github/") ? "copilot" : "codex";
        if (!options.agents.includes(agent) || !options.approvals.length) continue;
      }
      const path = project.path(name);
      if (existsSync(path)) placeFile(root, name, render(options));
    }
    return;
  }
  if (options.git && options.ignore) addLines(root, ".gitignore", [".env", ".env.*", "!.env.example", ".claude/settings.local.json", "CLAUDE.local.md"]);
  if (options.git && options.format) {
    const content = commitHook(options);
    if (placeFile(root, ".githooks/commit-msg", content, { executable: true }) !== false) {
      addLines(root, ".gitattributes", [".githooks/* text eol=lf"]);
      enableCommitCheck(root);
    }
  }
  installAgentFiles(root, { setup, controls: options.git });
  if (!setup) return;
  if (options.agents.includes("claude")) {
    const claudeFile = ["CLAUDE.md", ".claude/CLAUDE.md"].find((name) => existsSync(join(root, name)));
    if (!claudeFile) placeFile(root, "CLAUDE.md", "@AGENTS.md\n");
    else if (/^@(\.\.\/|\.\/)?AGENTS\.md\s*$/m.test(readFileSync(join(root, claudeFile), "utf8"))) report("ok", claudeFile);
    else report("differs", claudeFile, "does not import AGENTS.md; move the shared parts there and import it");
  }
  if (guide) report("draft", "AGENTS.md", "\n" + guide);
  if (existsSync(join(root, "AGENTS.md"))) {
    report(writeGuide ? "differs" : "ok", "AGENTS.md", "exists; left intact");
  } else if (writeGuide) placeFile(root, "AGENTS.md", guide);
  else report("todo", "AGENTS.md", "write this from the interview");
}

/** Runs the hook the way git would, so this also proves that core.hooksPath is set. */
function verifyCommitCheck(root) {
  const hook = join(root, ".githooks", "commit-msg");
  const type = existsSync(hook) && /^types='([^'|]+)/m.exec(readFileSync(hook, "utf8"))?.[1];
  if (!type) fail("No commit check from this plugin in .githooks/commit-msg");
  const folder = mkdtempSync(join(tmpdir(), "kickoff-"));
  const source = readFileSync(hook, "utf8");
  const multiline = source.includes("single_line='no'");
  const coauthors = source.includes("coauthors='yes'");
  const samples = [
    ["accepts a valid message", `${type}: try the check`, true],
    ["rejects free text", "try the check", false],
    ["checks body policy", `${type}: try the check\n\nMore detail`, multiline],
    ["checks co-author policy", `${type}: try the check\n\nCo-authored-by: A <a@example.com>`, coauthors],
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
try {
  if (["project", "git"].includes(scope) && target) {
    scaffoldProject(resolve(target), scope === "project");
    project.finish(options);
  } else if (["update", "rollback", "remove"].includes(scope) && target) {
    project = new Project(resolve(target), report);
    if (scope === "update") {
      project.update();
      project.finish(options);
    } else project.undo(scope === "remove", options);
  } else if (scope === "machine" && !target) installAgentFiles(null, { machine: true, controls: true });
  else if (scope === "verify" && target) verifyCommitCheck(resolve(target));
  else fail("Usage: scaffold.mjs project|git <dir> [options] | profile|template <action> | preferences show|save|reset | machine --approvals <list> | verify <dir> | update|rollback|remove <dir> [--apply <preview-id>]");
} catch (error) {
  report("FAILED", error.message);
}

if (results.some(({ status }) => status === "FAILED")) process.exitCode = 1;
console.log(process.exitCode ? "Failed:" : options.dryRun ? "Dry run, nothing written:" : "Done:");
for (const { status, path, note } of results) console.log(`  ${status.padEnd(8)} ${path}${note ? `  (${note})` : ""}`);
