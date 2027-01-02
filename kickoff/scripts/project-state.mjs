// SPDX-License-Identifier: GPL-3.0-or-later
import { createHash, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, unlinkSync, writeFileSync, chmodSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { generators, version } from "./render.mjs";
import { validate } from "./settings.mjs";

const manifest = ".kickoff/project.json";
const hookPath = "git config core.hooksPath";
const paths = new Set([...Object.keys(generators), ".gitignore", ".gitattributes", ".claude/settings.json", "AGENTS.md"]);
const hash = text => createHash("sha256").update(text).digest("hex");
export const fingerprint = text => hash(text.replace(/\r\n/g, "\n"));
const json = value => JSON.stringify(value, null, 2) + "\n";
const stat = path => lstatSync(path, { throwIfNoEntry: false });
const record = value => value && typeof value === "object" && !Array.isArray(value);
const semver = value => typeof value === "string" && /^\d+\.\d+\.\d+$/.test(value);

function read(path) {
  const info = stat(path);
  if (!info) return null;
  if (!info.isFile() || info.nlink !== 1) throw Error("Unsafe file: " + path);
  const bytes = readFileSync(path);
  const text = bytes.toString("utf8");
  if (!Buffer.from(text).equals(bytes)) throw Error("Expected UTF-8: " + path);
  return text;
}

function replace(path, text, mode) {
  if (text === null) return unlinkSync(path);
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const tmp = path + "." + randomUUID();
  writeFileSync(tmp, text, { flag: "wx", mode: 0o600 });
  try {
    chmodSync(tmp, mode);
    renameSync(tmp, path);
  } finally {
    if (stat(tmp)) unlinkSync(tmp);
  }
}

export function parseState(text) {
  if (text === null) return { schema: 1, version, configurations: [], files: {} };
  const state = JSON.parse(text);
  if (state?.schema !== 1 || !semver(state.version) || !record(state.files) || !Array.isArray(state.configurations) ||
      state.version.localeCompare(version, "en", { numeric: true }) > 0) throw Error("Unsupported Kickoff metadata");
  for (const config of state.configurations) {
    if (!record(config) || !Array.isArray(config.agents) || typeof config.git !== "boolean" ||
        (config.git && (!Array.isArray(config.approvals) || !Array.isArray(config.types) ||
        ["format", "singleLine", "keepAttribution", "ignore"].some(key => typeof config[key] !== "boolean")))) {
      throw Error("Invalid Kickoff configuration");
    }
    validate({ ...config });
  }
  for (const [name, entry] of Object.entries(state.files)) {
    if (!paths.has(name) || !record(entry) || !/^[a-f0-9]{64}$/.test(entry.sha256) ||
        !semver(entry.version) || !Number.isInteger(entry.config) ||
        !state.configurations[entry.config] || (name !== "CLAUDE.md" && Object.hasOwn(generators, name) &&
        !state.configurations[entry.config].git)) {
      throw Error("Invalid Kickoff metadata: " + name);
    }
  }
  return state;
}

export class Project {
  constructor(root, report) {
    this.root = realpathSync(root);
    this.report = report;
    this.changes = [];
    this.original = read(this.path(manifest));
    this.state = parseState(this.original);
    const home = resolve(process.env.KICKOFF_HOME || join(homedir(), ".kickoff"));
    const directory = join(home, "history");
    let existing = directory;
    while (!stat(existing) && existing !== dirname(existing)) existing = dirname(existing);
    const location = relative(this.root, resolve(realpathSync(existing), relative(existing, directory)));
    if ((!isAbsolute(location) && location !== ".." && !location.startsWith(".." + sep)) || stat(directory)?.isSymbolicLink()) {
      throw Error("Keep local history outside the project in a real directory");
    }
    this.history = join(directory, hash(this.root) + ".json");
    this.previous = read(this.history);
    this.stack = JSON.parse(this.previous ?? "[]");
    if (!Array.isArray(this.stack)) throw Error("Invalid local history");
  }

  path(name) {
    if (!paths.has(name) && name !== manifest) throw Error("Unexpected managed path: " + name);
    let path = this.root;
    for (const part of name.split("/")) {
      path = join(path, part);
      if (stat(path)?.isSymbolicLink()) throw Error("Refusing symbolic link: " + name);
    }
    return path;
  }

  name(path) {
    return relative(this.root, resolve(path)).split(sep).join("/");
  }

  git(...args) {
    return execFileSync("git", ["-C", this.root, ...args], { encoding: "utf8", stdio: "pipe" }).trim();
  }

  current(name) {
    if (name !== hookPath) return read(this.path(name));
    if (this.git("rev-parse", "--show-prefix")) throw Error("Not the repository root");
    try {
      return this.git("config", "--local", "--get-all", "core.hooksPath");
    } catch (error) {
      if (error.status === 1) return null;
      throw error;
    }
  }

  queue(name, after, mode) {
    const before = this.current(name);
    if (before === after) return;
    const info = name === hookPath ? undefined : stat(this.path(name));
    this.changes.push({ name, before, after, mode: info ? info.mode & 0o777 : mode ?? 0o600 });
  }

  configuration(options) {
    const { dryRun, adopt, ...choices } = options;
    const config = options.git ? choices : { agents: options.agents, git: false };
    const list = this.state.configurations;
    const found = list.findIndex(item => json(item) === json(config));
    return found < 0 ? list.push(config) - 1 : found;
  }

  track(name, content, options, origin) {
    const config = this.configuration(options);
    const previous = this.state.files[name];
    this.state.files[name] = { version, sha256: fingerprint(content), config, origin: previous?.origin ?? origin };
  }

  setup(path, content, options, executable) {
    const name = this.name(path);
    if (options.adopt) return;
    this.queue(name, content, executable ? 0o755 : 0o644);
    this.track(name, content, options, this.changes.at(-1)?.before === null ? "created" : "merged");
  }

  adopt(path, content, options) {
    const name = this.name(path);
    if (!Object.hasOwn(generators, name) || this.state.files[name]) return;
    if (this.current(name)?.replace(/\r\n/g, "\n") !== content) return;
    this.track(name, content, options, "adopted");
    this.report("adopt", name, "original retained on removal");
  }

  update() {
    this.requireMetadata();
    for (const [name, entry] of Object.entries(this.state.files)) {
      const current = this.current(name);
      if (current === null || fingerprint(current) !== entry.sha256) {
        this.report(current === null ? "missing" : "custom", name, "left alone");
        continue;
      }
      const render = generators[name];
      if (!render) {
        this.report("shared", name, "review merged settings separately");
        continue;
      }
      const content = render(this.state.configurations[entry.config]);
      if (fingerprint(content) !== entry.sha256) {
        this.queue(name, content);
        this.report("update", name, entry.version + " -> " + version);
      } else this.report("ok", name);
      entry.version = version;
      entry.sha256 = fingerprint(content);
    }
  }

  requireMetadata() {
    if (!this.original) throw Error("No Kickoff metadata. Review legacy projects with project --adopt --dry-run.");
  }

  finish(options) {
    if (!this.original && !options.adopt && options.token === undefined) this.configuration(options);
    this.state.version = version;
    const next = json(this.state);
    if (this.changes.length || (this.state.configurations.length && next !== this.original)) {
      this.queue(manifest, next, 0o644);
      this.report(this.original ? "record" : "create", manifest, "local recovery history outside project");
    }
    if (!this.changes.length) {
      if (options.token) throw Error("Preview no longer applies");
      return;
    }
    if (this.stack.length && this.stack.at(-1).state !== hash(this.original ?? "")) {
      throw Error("Project metadata differs from local history. Review before changing it.");
    }
    const files = this.changes.map(({ name, before, after, mode }) => ({
      name, before, mode, expected: after === null ? null : hash(after),
    }));
    this.stack.push({ state: hash(next), files });
    this.apply(options);
  }

  undo(all, options) {
    this.requireMetadata();
    if (!this.stack.length) throw Error("No local history for this project. Nothing removed.");
    const targets = new Map();
    let state = this.original;
    do {
      const step = this.stack.pop();
      if (step.state !== hash(state ?? "")) throw Error("Metadata does not match local history");
      for (const { name, expected, before, mode } of step.files) {
        const current = targets.has(name) ? targets.get(name).before : this.current(name);
        if ((current === null ? null : hash(current)) !== expected) {
          this.report("conflict", name, "changed since installation");
          throw Error("Resolve the conflict first. Nothing restored.");
        }
        targets.set(name, { before, mode });
      }
      const metadataChange = step.files.find(file => file.name === manifest);
      if (metadataChange) state = metadataChange.before;
    } while (all && this.stack.length);
    if (all && state !== null) throw Error("Incomplete local history. Use rollback for local changes only.");
    for (const [name, { before, mode }] of targets) {
      if (name === hookPath) {
        const active = join(this.root, ".githooks");
        const fallback = resolve(this.root, this.git("rev-parse", "--git-common-dir"), "hooks");
        if (before !== null || this.git("config", "--get-all", "core.hooksPath") !== ".githooks" ||
            (stat(active) && readdirSync(active).some(file => file !== "commit-msg")) ||
            (stat(fallback) && readdirSync(fallback).some(file => !file.endsWith(".sample")))) {
          throw Error("Review other Git hooks before restoring core.hooksPath");
        }
      }
      this.queue(name, before, mode);
      this.report(before === null ? (name === hookPath ? "unset" : "remove") : "restore", name);
    }
    this.apply(options);
  }

  write(change, reverse = false) {
    const { name, before, after, mode } = change;
    if (this.current(name) !== (reverse ? after : before)) throw Error("Changed during operation: " + name);
    const value = reverse ? before : after;
    if (name === hookPath) {
      if (value === null) this.git("config", "--local", "--unset", "core.hooksPath");
      else if (value === ".githooks") this.git("config", "--local", "core.hooksPath", value);
      else throw Error("Unsafe hooks path");
    } else replace(this.path(name), value, mode);
  }

  apply({ dryRun, token }) {
    const id = hash(JSON.stringify([this.root, this.original, this.previous, this.changes])).slice(0, 20);
    if (dryRun) {
      if (token !== undefined) this.report("preview", "--apply " + id);
      return;
    }
    if (token !== undefined && token !== id) throw Error("Preview changed. Review a new preview before applying.");
    const dir = dirname(this.history);
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const lock = this.history + ".lock";
    writeFileSync(lock, json({ previous: this.previous, changes: this.changes }), { flag: "wx", mode: 0o600 });
    const done = [];
    try {
      if (read(this.history) !== this.previous || read(this.path(manifest)) !== this.original) {
        throw Error("Project history changed. Retry.");
      }
      // Keep the lock and recovery data if restoring a partial write fails.
      for (const change of this.changes) {
        this.write(change);
        done.push(change);
      }
      replace(this.history, json(this.stack), 0o600);
    } catch (error) {
      for (const change of done.reverse()) this.write(change, true);
      unlinkSync(lock);
      throw error;
    }
    unlinkSync(lock);
  }
}
