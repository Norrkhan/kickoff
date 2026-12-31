// SPDX-License-Identifier: GPL-3.0-or-later
import { accessSync, constants, lstatSync, readFileSync, realpathSync, statSync } from "node:fs";
import { delimiter, isAbsolute, join, relative, resolve, sep } from "node:path";
import { homedir } from "node:os";
import { spawnSync } from "node:child_process";
import { fingerprint, parseState } from "./project-state.mjs";
import { commitHook, generators, version } from "./render.mjs";
import { validate } from "./preferences.mjs";
import { auditInstructions } from "./audit.mjs";

const metadata = ".kickoff/project.json";
const hook = ".githooks/commit-msg";
const levels = ["critical", "warning", "review", "tip", "info", "ok"];
const windows = process.platform === "win32";
const stat = path => lstatSync(path, { throwIfNoEntry: false });
const child = (root, path) => {
  const name = relative(root, path);
  return !isAbsolute(name) && name !== ".." && !name.startsWith(".." + sep);
};

function reader(root, add) {
  function locate(name) {
    const target = resolve(root, name);
    if (!child(root, target)) return;
    let path = root;
    for (const part of relative(root, target).split(sep)) {
      path = join(path, part);
      const info = stat(path);
      if (!info) return;
      if (info.isSymbolicLink()) throw Error("link");
    }
    return path;
  }
  function present(name) {
    try { return Boolean(locate(name)); } catch { return false; }
  }
  const cache = new Map();
  function read(name) {
    if (cache.has(name)) return cache.get(name);
    let text = null;
    try {
      const file = locate(name);
      if (file) {
        const info = stat(file);
        if (!info.isFile() || info.nlink !== 1 || info.size > 1024 * 1024) throw Error("unsafe");
        text = readFileSync(file, "utf8");
      }
    } catch {
      add("warning", "file.skipped", "Cannot safely inspect this file. Check links, access and the 1 MiB limit.", name);
    }
    cache.set(name, text);
    return text;
  }
  return { root, read, present, add };
}

function executable(root, program) {
  const extensions = windows ? (program === "git" ? [".exe"] : [".exe", ".cmd", ".bat", ".ps1"]) : [""];
  for (const dir of (process.env.PATH ?? "").split(delimiter)) {
    if (!isAbsolute(dir)) continue;
    for (const suffix of extensions) {
      try {
        const path = realpathSync.native(join(dir, program + suffix));
        if (child(root, path) || !statSync(path).isFile()) continue;
        accessSync(path, constants.X_OK);
        return path;
      } catch { /* Continue through PATH. */ }
    }
  }
}

function environment({ add, root }, state) {
  const major = Number(process.versions.node.split(".")[0]);
  add(major >= 20 ? "ok" : "critical", "runtime.node", "Node " + process.versions.node + " (minimum 20).");
  const home = resolve(process.env.KICKOFF_HOME || join(homedir(), ".kickoff"));
  let agents = [];
  try {
    const file = join(home, "preferences.json");
    const info = stat(file);
    if (!info) add("info", "preferences.defaults", "No saved preferences. Built-in defaults apply.");
    else {
      if (!info.isFile() || info.size > 65536 || info.nlink !== 1) throw Error("unsafe");
      agents = validate(JSON.parse(readFileSync(file, "utf8"))).agents ?? [];
      add("ok", "preferences.valid", "Saved preferences passed validation.");
    }
  } catch {
    add("warning", "preferences.invalid", "Cannot load personal preferences. Inspect them privately before setup.");
  }
  const selected = new Set(state ? state.configurations.flatMap(item => item.agents) : agents);
  for (const agent of ["claude", "codex", "copilot"]) {
    if (executable(root, agent)) add("ok", "path." + agent, agent + " launcher found on this process PATH.");
    else add(selected.has(agent) ? "review" : "info", "path." + agent, agent + " launcher not found on this PATH." +
      (selected.has(agent) ? " Check for a desktop-only install or a different shell." : " Optional here."));
  }
  add("info", "path.scope", "Only the current process PATH was inspected. Agent sign-in and live permissions are unverified.");
  try {
    const other = JSON.parse(readFileSync(new URL("../.codex-plugin/plugin.json", import.meta.url))).version;
    add(other === version ? "ok" : "warning", "plugin.manifests", other === version
      ? "Both manifests in this package declare " + version + "." : "The package manifests differ. Check the installed release.");
  } catch { add("warning", "plugin.manifests", "Cannot read the Codex manifest."); }

  for (const [agent, base] of [["claude", process.env.CLAUDE_CONFIG_DIR], ["codex", process.env.CODEX_HOME]]) {
    const dir = resolve(base || join(homedir(), "." + agent), "plugins/cache/kickoff/kickoff", version);
    const cached = reader(dir, () => {}).read("." + agent + "-plugin/plugin.json");
    let matches = false;
    try { matches = JSON.parse(cached)?.version === version; } catch { /* Optional cache. */ }
    add("info", "cache." + agent, agent + (matches ? " has a matching Kickoff cache entry." :
      " has no confirmed matching cache entry.") + " Verify the active version in the host.");
  }
}

function checkGit({ root, add, read, present }, state, doctor) {
  const source = read(hook);
  const expected = Boolean(state?.files[hook] || source !== null || state?.configurations.some(c => c.git && c.format));
  if (!doctor && !expected) return;
  const git = executable(root, "git");
  if (!git) return add(expected ? "warning" : "info", "git.path", "Git not found on trusted PATH. Cannot inspect hook activation.");
  const run = (...args) => {
    const result = spawnSync(git, args, { cwd: root, timeout: 4000, windowsHide: true, encoding: "utf8", maxBuffer: 16384,
      env: { ...process.env, GIT_OPTIONAL_LOCKS: "0", GIT_TERMINAL_PROMPT: "0" } });
    return result.status === 0 ? result.stdout.trim() : undefined;
  };
  const gitVersion = /^git version (\d+(?:\.\d+)+)/.exec(run("--version") ?? "")?.[1];
  if (!gitVersion) return add("warning", "git.unavailable", "Git was found but did not return a version.");
  if (doctor) add("ok", "git.version", "Git " + gitVersion + ".");
  if (process.env.GIT_DIR || process.env.GIT_WORK_TREE) {
    return add("review", "git.environment", "Git environment overrides are active. Recheck in a clean shell.");
  }
  const prefix = run("rev-parse", "--show-prefix");
  if (prefix !== "") return add(expected ? "warning" : "info", "git.root", prefix === undefined ?
    "No readable Git worktree detected. Skip Git checks if intentional." : "Run at the repository root to inspect hook activation.");
  if (!expected) return add("info", "hook.optional", "No Kickoff commit check detected or requested.");
  if (source === null) {
    if (!state?.files[hook]) add("warning", "hook.absent", "No default hook. Check whether a custom hook handles formatting.", hook);
    return;
  }
  const active = run("rev-parse", "--git-path", "hooks/commit-msg");
  if (!active || resolve(root, active) !== join(root, hook)) {
    add("warning", "hook.inactive", "Git resolves another hook path. Check for delegation before changing it.", hook);
  } else if (present(hook)) {
    try {
      accessSync(join(root, hook), constants.X_OK);
      add("ok", "hook.path", "Git points to the commit hook. Behavior was not executed.", hook);
    } catch { add("critical", "hook.executable", "The hook is not executable. Review its mode.", hook); }
  }
  if (source.includes("\r\n") || !source.trim()) add("warning", "hook.content", "Check empty content or CRLF line endings before relying on this hook.", hook);
  if (!state?.files[hook]) {
    const types = /^types='([a-z0-9|-]+)'$/m.exec(source)?.[1].split("|");
    const options = { types, singleLine: !source.includes("single_line='no'"), keepAttribution: source.includes("coauthors='yes'") };
    if (!types || commitHook(options) !== source) add("review", "hook.custom", "Older or custom commit check. Review before running verify.", hook);
    else add("ok", "hook.template", "Matches the current commit template.", hook);
  }
}

function managedFiles({ read, add }) {
  const text = read(metadata);
  if (text === null) {
    add("info", "metadata.absent", "No project record available. Inspect existing conventions before optional adoption.");
    return;
  }
  let state;
  try { state = parseState(text); }
  catch {
    add("warning", "metadata.invalid", "Unreadable or unsupported project record. Review before maintenance.", metadata);
    return;
  }
  if (state.version !== version) add("review", "metadata.version", "Earlier project version. Preview Kickoff update.", metadata);
  else add("ok", "metadata.valid", "Project record matches this version.", metadata);
  for (const [file, entry] of Object.entries(state.files)) {
    const current = read(file);
    if (current === null) {
      add(file === hook || file.includes("approval") ? "critical" : "warning", "managed.missing",
        "Recorded file unavailable. Check whether removal was intentional.", file);
    } else if (fingerprint(current) !== entry.sha256) {
      add("review", "managed.custom", "Content changed since setup. Compare before any replacement.", file);
    } else if (generators[file] && fingerprint(generators[file](state.configurations[entry.config])) !== entry.sha256) {
      add("warning", "managed.outdated", "A different template is available. Preview Kickoff update.", file);
    } else add("ok", "managed.match", "Matches recorded content.", file);
  }
  return state;
}

function checkWiring({ read, add }, state) {
  const rulesFile = ".codex/rules/approval.rules";
  const rules = read(rulesFile);
  if (rules !== null) {
    const prompts = /^\s*decision\s*=\s*["']prompt["']/m.test(rules);
    if (!prompts) add(state?.files[rulesFile] ? "warning" : "review", "approval.rules",
      "No explicit prompt decision found. Review the Codex policy.", rulesFile);
    else add("info", "approval.rules", "Codex prompt rules found. Check actual matches with execpolicy.", rulesFile);
  }
  for (const [agent, config, script, event] of [
    ["claude", ".claude/settings.json", ".claude/hooks/approval-gate.mjs", "PreToolUse"],
    ["copilot", ".github/hooks/approval-gate.json", ".github/hooks/approval-gate.mjs", "preToolUse"],
  ]) {
    const text = read(config);
    const gate = read(script);
    const expected = Boolean(state?.files[script]);
    if (text === null && gate === null && !expected) continue;
    if (gate !== null) {
      // Parse via stdin and never forward compiler diagnostics containing source text.
      const syntax = spawnSync(process.execPath, ["--input-type=module", "--check"], {
        input: gate, timeout: 5000, windowsHide: true, env: { ...process.env, NODE_OPTIONS: "", NODE_COMPILE_CACHE: "" },
      });
      if (syntax.status === 1 || !gate.trim()) {
        add("critical", "approval.syntax", "The approval script is empty or failed the Node syntax check.", script);
      } else if (syntax.status !== 0) {
        add("review", "approval.unverified", "Could not check the approval script syntax.", script);
      }
    }
    let entries;
    try {
      const parsed = text === null ? {} : JSON.parse(text);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw Error();
      const hooks = parsed.hooks?.[event] ?? [];
      if (!Array.isArray(hooks)) throw Error();
      entries = agent === "claude" ? hooks.flatMap(group => group?.hooks ?? []) : hooks;
    } catch {
      add("warning", "settings.invalid", "Inspect JSON and hook structure. This file could not be validated.", config);
      continue;
    }
    const wired = entries.some(entry => entry?.type === "command" && typeof entry.command === "string" &&
      [entry.command, ...(Array.isArray(entry.args) ? entry.args : [])]
      .some(value => typeof value === "string" && value.replaceAll("\\", "/").includes(script)));
    if (wired && gate === null && !expected) add("critical", "approval.missing", "Configured approval script is unavailable.", script);
    if (!wired && gate !== null) add(expected ? "warning" : "review", "approval.unwired", "No matching hook reference found. Check registration.", config);
    if (wired && gate !== null) add("ok", "approval.reference", "Found a hook reference and script. Live approval is unverified.", config);
  }
}

function main() {
  const [mode, ...rest] = process.argv.slice(2);
  const args = rest.filter(arg => arg !== "--json");
  if (!["doctor", "check"].includes(mode) || args.length > 1 || args[0]?.startsWith("--")) {
    throw Error("usage");
  }
  const root = realpathSync.native(args[0] ?? ".");
  if (!statSync(root).isDirectory()) throw Error("folder");
  const findings = [];
  const add = (severity, code, message, file, line) => findings.push({ severity, code, message, file, line });
  const context = reader(root, add);
  const state = managedFiles(context);
  if (mode === "doctor") environment(context, state);
  checkGit(context, state, mode === "doctor");
  checkWiring(context, state);
  if (mode === "check") auditInstructions(context, state);
  findings.sort((a, b) => levels.indexOf(a.severity) - levels.indexOf(b.severity));
  const summary = Object.fromEntries(levels.map(level => [level, findings.filter(item => item.severity === level).length]));
  if (rest.includes("--json")) console.log(JSON.stringify({ version, mode, summary, findings }, null, 2));
  else {
    console.log("Kickoff " + version + " / " + mode);
    for (const { severity, code, message, file, line } of findings) {
      const where = file ? file + (line ? ":" + line : "") + "  " : "";
      console.log(severity.padEnd(9) + code + "  " + where + message);
    }
  }
  if (summary.critical || summary.warning) process.exitCode = 1;
}

try { main(); }
catch {
  console.error("Could not run diagnostics. Check folder access and usage: node diagnostics.mjs doctor|check [folder] [--json]");
  process.exitCode = 2;
}
