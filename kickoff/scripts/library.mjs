// SPDX-License-Identifier: GPL-3.0-or-later
import { lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { homedir } from "node:os";
import { parseState } from "./project-state.mjs";
import { defaults, validate } from "./settings.mjs";

const home = resolve(process.env.KICKOFF_HOME || join(homedir(), ".kickoff"));
const guidance = JSON.parse(readFileSync(new URL("../templates/guidance.json", import.meta.url), "utf8"));
const presets = {
  development: { git: true, format: true },
  research: { git: false, format: false },
  ttrpg: { git: true, types: ["session", "lore", "npc", "rules", "docs", "fix", "chore"] },
  documentation: { git: false, format: false },
};
const kinds = [...Object.keys(presets), "general"];
const commonTypes = new Set([...defaults.types, ...presets.ttrpg.types, "source", "notes", "analysis", "draft", "edit"]);
const stat = path => lstatSync(path, { throwIfNoEntry: false });
const json = value => JSON.stringify(value, null, 2);
const builtIn = (group, name) => group === "profile" && Object.hasOwn(presets, name);

function directory(group) {
  const dir = join(home, group + "s");
  if (stat(home)?.isSymbolicLink() || stat(dir)?.isSymbolicLink()) throw Error("Refusing linked library directory");
  return dir;
}

function location(group, name) {
  if (typeof name !== "string" || !/^[a-z][a-z0-9-]{0,47}$/.test(name) ||
      /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/.test(name)) {
    throw Error("Use a portable lowercase name (letters, numbers and hyphens, up to 48 characters)");
  }
  return join(directory(group), name + ".json");
}

function readJson(path) {
  const info = stat(path);
  if (!info?.isFile() || info.nlink !== 1 || info.size > 1024 * 1024) throw Error("Missing or unsafe library file or project metadata");
  try { return JSON.parse(readFileSync(path, "utf8")); }
  catch { throw Error("Invalid JSON in library file or project metadata"); }
}

function checked(group, data) {
  if (data?.schema !== 1 || !kinds.includes(data.kind) || !data.settings ||
      Object.keys(data).some(key => !["schema", "kind", "settings", "blocks"].includes(key))) throw Error("Invalid library entry");
  validate(data.settings);
  if (group === "template") {
    if (!Array.isArray(data.blocks) || data.blocks.some(key => typeof key !== "string" || !Object.hasOwn(guidance, key)) ||
        new Set(data.blocks).size !== data.blocks.length ||
        Object.keys(data.settings).some(key => ["agents", "approvals"].includes(key)) ||
        data.settings.types?.some(type => !commonTypes.has(type))) throw Error("Invalid template settings or guidance");
  } else if (data.blocks !== undefined || Object.keys(defaults).some(key => !Object.hasOwn(data.settings, key))) {
    throw Error("Incomplete profile");
  }
  return data;
}

export function loadEntry(group, name) {
  const path = location(group, name);
  if (builtIn(group, name)) return { schema: 1, kind: name, settings: presets[name] };
  return checked(group, readJson(path));
}

export function draft(entry) {
  if (!entry?.blocks?.length) return "";
  return "# Working agreements\n\n" + entry.blocks.map(key => "- " + guidance[key]).join("\n") + "\n";
}

function list(group) {
  const dir = directory(group);
  const names = group === "profile" ? Object.keys(presets) : [];
  if (stat(dir)) {
    for (const file of readdirSync(dir).sort()) {
      if (file.endsWith(".json") && !names.includes(file.slice(0, -5))) names.push(file.slice(0, -5));
    }
  }
  return names.map(name => {
    try { return { name, kind: loadEntry(group, name).kind, builtIn: builtIn(group, name) }; }
    catch { return { name, invalid: true }; }
  });
}

function suggest(root) {
  const names = readdirSync(root).map(name => name.toLowerCase());
  const signals = {
    development: /^(\.claude-plugin|\.codex-plugin|package\.json|pyproject\.toml|cargo\.toml|go\.mod|pom\.xml|src|.*\.sln)$/,
    research: /^(research|papers|bibliography|references|investigaci[oó]n|.*\.bib)$/,
    ttrpg: /^(sessions?|campaigns?|npcs?|sesiones|campa[ñn]a|personajes|worldbuilding)$/,
    documentation: /^(docs|documents|drafts|chapters|borradores|.*\.(docx|odt|tex))$/,
  };
  const matches = Object.keys(signals).filter(kind => names.some(name => signals[kind].test(name)));
  const relevant = group => list(group).filter(item => matches.includes(item.kind));
  return { matches, profiles: relevant("profile"), templates: relevant("template") };
}

function extract(root, index) {
  // Only metadata is read. Never copy free text, paths, approval decisions or agent lists.
  const dir = join(root, ".kickoff");
  if (stat(dir)?.isSymbolicLink()) throw Error("Refusing linked metadata directory");
  const state = parseState(json(readJson(join(dir, "project.json"))));
  const configs = state.configurations;
  if (index === undefined && configs.length !== 1) throw Error("Select the recorded configuration with --config <zero-based index>");
  if (index !== undefined && !/^(0|[1-9][0-9]*)$/.test(index)) throw Error("Invalid configuration index");
  const selected = configs[Number(index ?? 0)];
  if (!selected) throw Error("Unknown configuration index");
  return portable(selected);
}

function portable(selected) {
  const settings = { git: selected.git };
  if (selected.git) {
    for (const key of ["format", "singleLine", "keepAttribution", "ignore"]) settings[key] = selected[key];
    if (selected.types.every(type => commonTypes.has(type))) settings.types = selected.types;
    else console.log("Custom commit types omitted. Review target types explicitly.");
  }
  return settings;
}

export function manageLibrary(positional, flags, values, dryRun) {
  const [group, action, name, source] = positional;
  const profile = group === "profile";
  const { kind, blocks, config } = flags;
  if (action === "suggest" && profile && name && positional.length === 3) return console.log(json(suggest(name)));
  if (action === "list" && positional.length === 2) return console.log(json(list(group)));
  const path = location(group, name);
  if (action === "show" && positional.length === 3) {
    const entry = loadEntry(group, name);
    console.log(json(entry));
    if (!profile) console.log(draft(entry));
    return;
  }
  if (builtIn(group, name)) throw Error("Built-in profiles are read-only. Create a named copy.");
  if (action === "remove" && positional.length === 3) {
    loadEntry(group, name);
    console.log(dryRun ? "Would remove" : "Removing", path);
    if (!dryRun) unlinkSync(path);
    return;
  }
  const editing = profile && action === "edit";
  const exporting = !profile && action === "export";
  if (!(editing || exporting || action === "create") || positional.length !== (exporting ? 4 : 3)) {
    throw Error("Expected profile create|edit|show|list|remove|suggest or template create|export|show|list|remove|apply");
  }
  if (!editing && stat(path)) throw Error("Name already exists. Choose another name.");
  const entry = { schema: 1, kind: kind ?? (editing ? loadEntry(group, name).kind : "general"),
    settings: exporting ? extract(source, config) : profile ? values : portable(values) };
  if (!profile) entry.blocks = blocks ? blocks.split(",") : [];
  checked(group, entry);
  console.log(path, dryRun ? "(preview)" : "(save)");
  console.log(json(entry));
  if (!profile) console.log(draft(entry));
  if (dryRun) return;
  mkdirSync(directory(group), { recursive: true, mode: 0o700 });
  const temp = editing ? path + "." + process.pid : path;
  writeFileSync(temp, json(entry) + "\n", { flag: "wx", mode: 0o600 });
  if (editing) renameSync(temp, path);
}
