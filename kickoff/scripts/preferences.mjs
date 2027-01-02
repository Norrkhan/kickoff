// SPDX-License-Identifier: GPL-3.0-or-later
import { existsSync, readFileSync, mkdirSync, writeFileSync, renameSync, unlinkSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import { actions, defaults, modes, validate } from "./settings.mjs";
import { loadEntry, manageLibrary, draft } from "./library.mjs";

const home = process.env.KICKOFF_HOME || join(homedir(), ".kickoff");
const path = join(home, "preferences.json");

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
  if (argv[0] === "template" && argv[1] === "apply") {
    const [, , name, folder, ...flags] = argv;
    if (!name || !folder || folder.startsWith("-")) throw Error("Expected template apply <name> <folder>");
    argv = ["project", folder, "--template", name, ...flags];
  }
  const library = {};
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
    if (["--profile", "--template", "--kind", "--blocks", "--config"].includes(arg)) {
      const key = arg.slice(2);
      const value = argv[++i];
      if (!value || value.startsWith("-") || library[key] !== undefined) throw Error("Invalid or repeated " + arg);
      library[key] = value;
    } else if (arg === "--write-guide") library.writeGuide = true;
    else if (arg === "--adopt") adopt = true;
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
  const catalog = scope === "profile" || scope === "template";
  const project = ["project", "git"].includes(scope) && !adopt;
  const selecting = scope === "preferences" && target === "show";
  const creating = catalog && target === "create";
  const editing = scope === "profile" && target === "edit";
  const exporting = scope === "template" && target === "export";
  if ((library.profile && !(project || creating || selecting)) ||
      (library.template && !(project || selecting)) ||
      (library.writeGuide && !(scope === "project" && library.template)) ||
      (library.kind && !(creating || editing || exporting)) ||
      (library.config && !exporting) ||
      (library.blocks && !(exporting || (creating && scope === "template"))) ||
      (creating && scope === "template" && (overrides.agents || overrides.approvals || Object.keys(choices).length)) ||
      (catalog && !creating && !editing && (Object.keys(overrides).length || Object.keys(choices).length))) {
    throw Error("These library options do not apply to this command");
  }
  if (catalog && !creating && !editing) {
    manageLibrary(positional, library, null, dryRun);
    process.exit(0);
  }
  const template = library.template ? loadEntry("template", library.template) : undefined;
  const profile = editing ? loadEntry("profile", positional[2]) :
    library.profile ? loadEntry("profile", library.profile) : undefined;
  const saved = !adopt && existsSync(path) && scope !== "verify" && !(scope === "preferences" && target === "reset") ?
    validate(JSON.parse(readFileSync(path, "utf8"))) : {};
  const values = validate({ ...defaults, ...saved, ...template?.settings, ...profile?.settings, ...overrides });
  values.approvals = { ...values.approvals, ...choices };
  if (creating || editing) {
    if (creating && library.profile && !library.kind) library.kind = profile.kind;
    manageLibrary(positional, library, values, dryRun);
    process.exit(0);
  }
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
  const guide = draft(template);
  if (library.writeGuide && !guide) throw Error("Choose a template with guidance blocks");
  return { positional, guide, writeGuide: library.writeGuide,
    options: { ...values, approvals, dryRun, adopt, git: scope === "git" || values.git } };
}
