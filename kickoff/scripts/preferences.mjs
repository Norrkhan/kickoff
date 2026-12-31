// SPDX-License-Identifier: GPL-3.0-or-later
import { existsSync, readFileSync, mkdirSync, writeFileSync, renameSync, unlinkSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const home = process.env.KICKOFF_HOME || join(homedir(), ".kickoff");
const path = join(home, "preferences.json");
export const actions = ["commit", "push", "pr", "merge", "rebase"];
const modes = ["always", "never", "ask"];

function policy(selection) {
  // Older preferences stored only the actions requiring approval.
  if (Array.isArray(selection)) {
    if (selection.some(key => !actions.includes(key)) || new Set(selection).size !== selection.length) {
      throw Error("Invalid approvals");
    }
    return Object.fromEntries(actions.map(key => [key, selection.includes(key) ? "always" : "never"]));
  }
  if (!selection || typeof selection !== "object" || Object.keys(selection).length !== actions.length ||
      actions.some(key => !modes.includes(selection[key]))) throw Error("Invalid approval policy");
  return selection;
}

const defaults = {
  agents: ["claude", "codex", "copilot"],
  git: false,
  format: true,
  singleLine: true,
  keepAttribution: false,
  ignore: true,
  types: ["feat", "fix", "docs", "style", "refactor", "perf", "test", "build", "ci", "chore", "revert"],
  approvals: policy(actions),
};

export function validate(values) {
  if (!values || typeof values !== "object" || Array.isArray(values)) throw Error("Expected a preferences object");
  for (const [key, value] of Object.entries(values)) {
    if (!Object.hasOwn(defaults, key)) throw Error("Unknown preference: " + key);
    if (key === "approvals") values.approvals = policy(value);
    else if (Array.isArray(defaults[key])) {
      if (!Array.isArray(value) || value.length !== new Set(value).size || !value.length ||
          value.some(item => typeof item !== "string" || (key === "types"
            ? !/^[a-z][a-z0-9-]*$/.test(item) : !defaults[key].includes(item)))) throw Error("Invalid " + key);
    } else if (typeof value !== "boolean") throw Error("Invalid " + key);
  }
  return values;
}

export function parseArguments(argv) {
  if (["update", "rollback", "remove"].includes(argv[0])) {
    const [scope, target, flag, token] = argv;
    if (!target || target.startsWith("--") || argv.length > 4 ||
        !(argv.length === 2 || (argv.length === 3 && flag === "--dry-run") ||
          (argv.length === 4 && flag === "--apply" && /^[a-f0-9]{20}$/.test(token)))) {
      throw Error("Use " + scope + " <folder> [--dry-run | --apply <preview-id>]");
    }
    return { positional: [scope, target], options: { approvals: [], dryRun: !token, token: token ?? "" } };
  }
  const positional = [];
  const overrides = {};
  const choices = {};
  let dryRun = false, adopt = false;
  const switches = {
    "--git": ["git", true], "--no-git": ["git", false],
    "--format": ["format", true], "--no-format": ["format", false],
    "--multiline": ["singleLine", false], "--single-line": ["singleLine", true],
    "--keep-attribution": ["keepAttribution", true], "--no-attribution": ["keepAttribution", false],
    "--ignore": ["ignore", true], "--no-ignore": ["ignore", false],
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--adopt") adopt = true;
    else if (arg === "--dry-run") dryRun = true;
    else if (Object.hasOwn(switches, arg)) {
      const [key, value] = switches[arg];
      overrides[key] = value;
    } else if (arg === "--approval") {
      const [action, mode, extra] = (argv[++i] ?? "").split("=");
      if (!actions.includes(action) || !modes.includes(mode) || extra !== undefined || Object.hasOwn(choices, action)) {
        throw Error("Expected one --approval action=always|never|ask per action");
      }
      choices[action] = mode;
    } else if (["--agents", "--types", "--approvals"].includes(arg)) {
      const value = argv[++i];
      if (!value || value.startsWith("--")) throw Error("Missing value for " + arg);
      overrides[arg.slice(2)] = arg === "--approvals" && value === "none" ? [] :
        arg === "--approvals" && value === "all" ? actions : [...new Set(value.split(",").map(s => s.trim()))];
    } else if (arg.startsWith("-")) throw Error("Unknown option: " + arg);
    else positional.push(arg);
  }
  const [scope, target] = positional;
  if (adopt && !["project", "git"].includes(scope)) throw Error("Adoption requires project or git scope");
  const saved = !adopt && existsSync(path) && scope !== "verify" && !(scope === "preferences" && target === "reset") ?
    validate(JSON.parse(readFileSync(path, "utf8"))) : {};
  const values = validate({ ...defaults, ...saved, ...overrides });
  values.approvals = { ...values.approvals, ...choices };
  if (scope === "preferences") {
    if (!["show", "save", "reset"].includes(target) || positional.length !== 2) throw Error("Expected preferences show|save|reset");
    console.log(path, dryRun ? "(preview)" : target);
    console.log(JSON.stringify(target === "reset" ? defaults : values, null, 2));
    if (!dryRun && target === "save") {
      mkdirSync(home, { recursive: true });
      const tmp = path + "." + process.pid;
      writeFileSync(tmp, JSON.stringify(values, null, 2) + "\n", { flag: "wx", mode: 0o600 });
      renameSync(tmp, path);
    }
    if (!dryRun && target === "reset" && existsSync(path)) unlinkSync(path);
    process.exit(0);
  }
  const pending = actions.filter(action => values.approvals[action] === "ask");
  if (pending.length && (scope === "git" || (scope === "project" && values.git))) {
    throw Error("Ask the user which actions need approval in this project before continuing: " +
      pending.join(", ") + ". Pass --approval <action>=always or --approval <action>=never for each.");
  }
  if (scope === "machine" && (!overrides.approvals?.length || Object.keys(choices).length)) {
    throw Error("Specify --approvals explicitly. Use the machine skill for guided removal.");
  }
  if (scope === "git" && overrides.git === false) throw Error("Use project --no-git to skip Git");
  if (positional.length > 2) throw Error("Unexpected arguments");
  const approvals = actions.filter(action => values.approvals[action] === "always");
  return { positional, options: { ...values, approvals, dryRun, adopt, git: scope === "git" || values.git } };
}
