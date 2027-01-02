// Run from the plugin folder: node --test tests/enforcement.test.mjs
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, symlinkSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { gatedActions, gatedActionsInCommand } from "../templates/approval-gate.mjs";

const plugin = join(dirname(fileURLToPath(import.meta.url)), "..");
const gate = join(plugin, "templates", "approval-gate.mjs");
const scaffold = join(plugin, "scripts", "scaffold.mjs");
const folders = [];
after(() => folders.forEach((folder) => rmSync(folder, { recursive: true, force: true })));

function tempFolder() {
  const folder = mkdtempSync(join(tmpdir(), "kickoff test "));
  folders.push(folder);
  return folder;
}
process.env.KICKOFF_HOME = tempFolder();
const run = (args, options = {}) => spawnSync(process.execPath, args, { encoding: "utf8", ...options });
const git = (cwd, ...args) => spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd, encoding: "utf8" });

const gated = {
  'git commit -m "feat: x"': ["git commit"],
  "git add . && git commit -m 'feat: x' && git push": ["git commit", "git push"],
  'git -C "my repo" commit -m x': ["git commit"],
  "git -c user.name=x --no-pager push origin main": ["git push"],
  "git --git-dir .git commit": ["git commit"],
  "bash -c 'git push'": ["git push"],
  '& "C:\\Program Files\\Git\\bin\\git.exe" commit -m x': ["git commit"],
  "/usr/bin/git push": ["git push"],
  "git \\\n  push": ["git push"],
  "GIT PUSH": ["git push"],
  "(git push)": ["git push"],
  "git push;ls": ["git push"],
  "git rebase main": ["git rebase"],
  "gh pr create --fill": ["gh pr create"],
  "gh -R o/r pr merge 4": ["gh pr merge"],
  "glab mr create": ["glab mr create"],
  "gh repo create x --push": ["gh repo create"],
  "gh api repos/o/r/pulls -f title=x": ["gh api (write)"],
};
const free = [
  "git status", "git log --oneline -5", "git diff commit.txt", "git add .", "git stash push", "git merge-base a b",
  "git show HEAD", "gh pr view 3", "gh pr list", "glab mr list", "gh api repos/o/r/pulls", "ls .git commit", "npm test", "git",
];

test("gates commits, pushes and PR commands in every written form", () => {
  for (const [command, expected] of Object.entries(gated)) assert.deepEqual(gatedActionsInCommand(command), expected, command);
});
test("stays silent for everything else", () => {
  for (const command of free) assert.deepEqual(gatedActionsInCommand(command), [], command);
});
test("gates connector tools that write to a repository, not ones that read", () => {
  assert.deepEqual(gatedActions("mcp__github__create_pull_request", {}), ["create_pull_request"]);
  assert.deepEqual(gatedActions("mcp__github__push_files", {}), ["push_files"]);
  for (const name of ["list_pull_requests", "pull_request_read", "get_commit", "list_commits"]) {
    assert.deepEqual(gatedActions(`mcp__github__${name}`, {}), [], name);
  }
});
test("answers in each agent's format, and asks when it cannot read the input", () => {
  const answer = (input) => run([gate], { input }).stdout;
  const claude = JSON.parse(answer(JSON.stringify({ tool_name: "Bash", tool_input: { command: "git push" } })));
  assert.equal(claude.hookSpecificOutput.permissionDecision, "ask");
  for (const toolArgs of [{ command: "git push" }, JSON.stringify({ command: "git push" })]) {
    assert.equal(JSON.parse(answer(JSON.stringify({ toolName: "bash", toolArgs }))).permissionDecision, "ask");
  }
  assert.equal(answer(JSON.stringify({ tool_name: "Bash", tool_input: { command: "ls" } })), "");
  for (const value of ["not json", "null", "{}", "42"]) assert.match(answer(value), /"ask"/);
});
test("pathological input finishes quickly", () => {
  const started = Date.now();
  gatedActionsInCommand(`git ${"-c ".repeat(20000)}`);
  gatedActionsInCommand("git ".repeat(5000));
  assert.ok(Date.now() - started < 2000);
});

function projectWithHook(...options) {
  const root = tempFolder();
  execFileSync("git", ["init", "-q", "-b", "main", root]);
  const result = run([scaffold, "project", root, "--git", ...options]);
  assert.equal(result.status, 0, result.stderr);
  return root;
}
const commit = (root, ...args) => git(root, "commit", "--allow-empty", ...args);

test("commit check accepts single-line conventional commits only", () => {
  const root = projectWithHook();
  for (const message of ["feat: add x", "fix(api)!: drop y", "docs: héllo — ok"]) {
    const result = commit(root, "-m", message);
    assert.equal(result.status, 0, `${message}: ${result.stderr}`);
  }
  const rejected = [
    ["-m", "add x"], ["-m", "Feat: x"], ["-m", "feat:x"], ["-m", "wip: x"], ["-m", "#12 fix"],
    ["-m", "feat: x", "-m", "body"], ["-m", "feat: x\nsecond line"],
    ["-m", "feat: x", "-m", "Co-Authored-By: A <a@example.com>"],
    ["-m", "feat: x", "--trailer", "Co-authored-by: A <a@example.com>"],
  ];
  for (const args of rejected) assert.notEqual(commit(root, ...args).status, 0, args.join(" "));
});
test("commit check lets git's own merge message through", () => {
  const root = projectWithHook();
  commit(root, "-m", "feat: one");
  git(root, "checkout", "-q", "-b", "side");
  commit(root, "-m", "feat: two");
  git(root, "checkout", "-q", "main");
  const result = git(root, "merge", "--no-ff", "--no-edit", "side");
  assert.equal(result.status, 0, result.stderr);
});
test("verify passes when the check is on and fails when it is off", () => {
  const root = projectWithHook("--types", "lore,fix");
  const passing = run([scaffold, "verify", root]);
  assert.equal(passing.status, 0, passing.stdout + passing.stderr);
  git(root, "config", "--unset", "core.hooksPath");
  assert.equal(run([scaffold, "verify", root]).status, 1);
});
test("custom commit types replace the default list", () => {
  const root = projectWithHook("--types", "session,lore,fix");
  assert.equal(commit(root, "-m", "session: prep the heist").status, 0);
  assert.notEqual(commit(root, "-m", "feat: x").status, 0);
});

test("dry run writes nothing, and a second run changes nothing", () => {
  const root = tempFolder();
  execFileSync("git", ["init", "-q", root]);
  run([scaffold, "project", root, "--git", "--dry-run"]);
  assert.ok(!existsSync(join(root, ".githooks")) && !existsSync(join(root, ".gitignore")));
  run([scaffold, "project", root, "--git"]);
  assert.doesNotMatch(run([scaffold, "project", root, "--git"]).stdout, /create|merge|differs/);
});
test("existing files are merged or left alone, never replaced", () => {
  const root = tempFolder();
  execFileSync("git", ["init", "-q", root]);
  mkdirSync(join(root, ".claude"));
  writeFileSync(join(root, ".claude", "settings.json"), '{"model":"opus","permissions":{"ask":["Bash(rm *)"],"allow":["Bash(ls)"]}}');
  writeFileSync(join(root, "CLAUDE.md"), "my notes\n");
  writeFileSync(join(root, ".git", "hooks", "pre-commit"), "#!/bin/sh\n");
  const { stdout } = run([scaffold, "project", root, "--git"]);
  const settings = JSON.parse(readFileSync(join(root, ".claude", "settings.json"), "utf8"));
  assert.equal(settings.model, "opus");
  assert.deepEqual(settings.permissions.allow, ["Bash(ls)"]);
  assert.ok(settings.permissions.ask.includes("Bash(rm *)") && settings.permissions.ask.includes("PowerShell(git push *)"));
  assert.deepEqual(settings.attribution, { commit: "", pr: "", sessionUrl: false });
  assert.equal(readFileSync(join(root, "CLAUDE.md"), "utf8"), "my notes\n");
  assert.match(stdout, /differs\s+CLAUDE\.md/);
  assert.match(stdout, /differs\s+git config core\.hooksPath/);
});
test("machine scope writes only to the configured agent folders", () => {
  const home = tempFolder();
  const env = { ...process.env, CLAUDE_CONFIG_DIR: join(home, "claude"), CODEX_HOME: join(home, "codex"), COPILOT_HOME: join(home, "copilot") };
  mkdirSync(env.CLAUDE_CONFIG_DIR);
  writeFileSync(join(env.CLAUDE_CONFIG_DIR, "settings.json"), '{"theme":"dark"}');
  assert.equal(run([scaffold, "machine", "--approvals", "all"], { env }).status, 0);
  assert.equal(JSON.parse(readFileSync(join(env.CLAUDE_CONFIG_DIR, "settings.json"), "utf8")).theme, "dark");
  assert.equal(readFileSync(join(env.CLAUDE_CONFIG_DIR, "settings.json.before-kickoff"), "utf8"), '{"theme":"dark"}');
  const { command } = JSON.parse(readFileSync(join(env.COPILOT_HOME, "hooks", "approval-gate.json"), "utf8")).hooks.preToolUse[0];
  const result = spawnSync(command, { shell: true, encoding: "utf8", input: '{"toolName":"bash","toolArgs":{"command":"git push"}}' });
  assert.match(result.stdout, /"ask"/, result.stderr);
  assert.ok(existsSync(join(env.CODEX_HOME, "rules", "kickoff-approval.rules")));
});

test("plain setup leaves Git, attribution and approvals untouched", () => {
  const root = tempFolder();
  const result = run([scaffold, "project", root]);
  assert.equal(result.status, 0, result.stderr);
  for (const file of [".git", ".githooks", ".gitignore", ".gitattributes", ".github", ".codex", ".claude/hooks"]) {
    assert.ok(!existsSync(join(root, file)), file);
  }
  const settings = JSON.parse(readFileSync(join(root, ".claude/settings.json")));
  assert.ok(settings.permissions.deny.length && !settings.permissions.ask && !settings.attribution && !settings.hooks);
  assert.equal(readFileSync(join(root, "CLAUDE.md"), "utf8"), "@AGENTS.md\n");
});

test("saved defaults, preview, project overrides and reset stay separate from machine policy", () => {
  const home = tempFolder();
  const env = { ...process.env, KICKOFF_HOME: home, CLAUDE_CONFIG_DIR: join(home, "claude"),
    CODEX_HOME: join(home, "codex"), COPILOT_HOME: join(home, "copilot") };
  const call = (...args) => run([scaffold, ...args], { env });
  const file = join(home, "preferences.json");
  const save = ["preferences", "save", "--git", "--agents", "codex", "--approvals", "push", "--no-format"];
  assert.equal(call(...save, "--dry-run").status, 0);
  assert.ok(!existsSync(file));
  assert.equal(call(...save).status, 0);
  assert.notEqual(call("machine").status, 0);
  for (const key of ["CODEX_HOME", "CLAUDE_CONFIG_DIR", "COPILOT_HOME"]) assert.ok(!existsSync(env[key]));
  const root = tempFolder();
  call("project", root, "--no-git");
  assert.ok(!existsSync(join(root, ".gitignore")));
  assert.equal(call("project", root).status, 0);
  assert.ok(!existsSync(join(root, ".githooks")) && !existsSync(join(root, ".claude")));
  const rules = readFileSync(join(root, ".codex/rules/approval.rules"), "utf8");
  assert.match(rules, /"push"/);
  assert.doesNotMatch(rules, /"commit"|"pr"|"-C"/);
  assert.equal(JSON.parse(readFileSync(file)).git, true);
  assert.notEqual(call("preferences", "save", "--approvals", "oops").status, 0);
  call("preferences", "reset", "--dry-run");
  assert.ok(existsSync(file));
  call("preferences", "reset");
  assert.ok(!existsSync(file));
  writeFileSync(file, '{"git":"yes"}');
  const empty = tempFolder();
  assert.notEqual(call("project", empty).status, 0);
  assert.ok(!existsSync(join(empty, "CLAUDE.md")));
});

test("standalone Git selects approval actions for Claude and Copilot without changing instructions", () => {
  const root = tempFolder();
  const args = [scaffold, "git", root, "--no-ignore", "--no-format", "--keep-attribution", "--approvals", "pr,push"];
  assert.equal(run(args).status, 0);
  for (const file of ["CLAUDE.md", "AGENTS.md", ".gitignore", ".githooks"]) assert.ok(!existsSync(join(root, file)));
  const settings = JSON.parse(readFileSync(join(root, ".claude/settings.json")));
  assert.ok(!settings.attribution && !settings.permissions.deny);
  assert.equal(settings.hooks.PreToolUse.length, 1);
  assert.doesNotMatch(run(args).stdout, /create|differs|merge /);
  for (const dir of [".claude", ".github"]) {
    const script = join(root, dir, "hooks/approval-gate.mjs");
    const check = command => run([script], { input: JSON.stringify({ toolName: "bash", toolArgs: { command } }) }).stdout;
    assert.equal(check("git commit -m x"), "");
    assert.equal(check("git merge branch"), "");
    assert.match(check("git push"), /ask/);
    assert.match(check("gh pr create"), /ask/);
  }
});

test("multiline and co-author policies are independent of approvals", () => {
  for (const flags of [["--multiline"], ["--keep-attribution"], ["--multiline", "--keep-attribution"]]) {
    const root = projectWithHook("--approvals", "none", ...flags);
    assert.ok(!existsSync(join(root, ".codex")) && !existsSync(join(root, ".github")));
    const result = run([scaffold, "verify", root]);
    assert.equal(result.status, 0, result.stdout);
    assert.notEqual(commit(root, "-m", "bad", "-m", "feat: body").status, 0);
  }
});

test("custom scripts are never activated automatically", () => {
  const root = tempFolder();
  git(root, "init", "-q");
  for (const file of [".githooks/commit-msg", ".claude/hooks/approval-gate.mjs", ".github/hooks/approval-gate.mjs"]) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), "custom");
  }
  assert.match(run([scaffold, "git", root]).stdout, /differs/);
  assert.ok(!JSON.parse(readFileSync(join(root, ".claude/settings.json"))).hooks);
  assert.ok(!existsSync(join(root, ".github/hooks/approval-gate.json")));
  assert.notEqual(git(root, "config", "--get", "core.hooksPath").stdout.trim(), ".githooks");
});

test("each approval group works on its own and preserves existing Claude hooks", () => {
  const commands = { commit: "git commit", push: "git push", pr: "glab mr create", merge: "git merge topic", rebase: "git rebase main" };
  for (const action of Object.keys(commands)) {
    const root = tempFolder();
    mkdirSync(join(root, ".claude"));
    const path = join(root, ".claude/settings.json");
    const existing = { matcher: "Read", hooks: [{ type: "command", command: "echo existing" }] };
    writeFileSync(path, JSON.stringify({ hooks: { PreToolUse: [existing] } }));
    const result = run([scaffold, "git", root, "--approvals", action, "--agents", "claude", "--no-format"]);
    assert.equal(result.status, 0, result.stderr);
    const hooks = JSON.parse(readFileSync(path)).hooks.PreToolUse;
    assert.deepEqual(hooks[0], existing);
    assert.equal(hooks.length, 2);
    for (const [group, command] of Object.entries(commands)) {
      const input = JSON.stringify({ tool_name: "Bash", tool_input: { command } });
      const reply = run([join(root, ".claude/hooks/approval-gate.mjs")], { input });
      assert.equal(reply.status, 0, reply.stderr);
      assert.equal(reply.stdout.includes('"ask"'), group === action, action + " / " + command);
    }
  }
});

test("setup respects malformed settings and unrelated inactive Git hooks", () => {
  const root = tempFolder();
  git(root, "init", "-q");
  mkdirSync(join(root, ".githooks"));
  writeFileSync(join(root, ".githooks/pre-push"), "custom");
  mkdirSync(join(root, ".claude"));
  const file = join(root, ".claude/settings.json");
  writeFileSync(file, '{"permissions":{"ask":"custom"}}');
  const result = run([scaffold, "project", root, "--git"]);
  assert.match(result.stdout, /unexpected settings/);
  assert.match(result.stdout, /review other/);
  assert.equal(readFileSync(file, "utf8"), '{"permissions":{"ask":"custom"}}');
  assert.notEqual(git(root, "config", "--get", "core.hooksPath").stdout.trim(), ".githooks");
});

test("ask requires a project decision before writing and keeps the remaining approvals", () => {
  const home = tempFolder();
  const env = { ...process.env, KICKOFF_HOME: home, CODEX_HOME: join(home, "codex") };
  const call = (...args) => run([scaffold, ...args], { env });
  const save = call("preferences", "save", "--agents", "claude,codex", "--git", "--no-format",
    "--approvals", "all", "--approval", "commit=ask");
  assert.equal(save.status, 0, save.stderr);
  const file = join(home, "preferences.json");
  const original = readFileSync(file, "utf8");
  assert.deepEqual(JSON.parse(original).approvals, {
    commit: "ask", push: "always", pr: "always", merge: "always", rebase: "always",
  });
  for (const [scope, choice] of [["project", "always"], ["git", "never"]]) {
    const root = tempFolder();
    for (const flags of [[], ["--dry-run"]]) {
      const result = call(scope, root, ...flags);
      assert.equal(result.status, 2);
      assert.match(result.stderr, /Ask the user.*commit/);
    }
    for (const path of [".gitignore", ".claude", ".codex", "CLAUDE.md"]) assert.ok(!existsSync(join(root, path)));
    const result = call(scope, root, "--approval", "commit=" + choice);
    assert.equal(result.status, 0, result.stderr);
    const rules = readFileSync(join(root, ".codex/rules/approval.rules"), "utf8");
    const ask = JSON.parse(readFileSync(join(root, ".claude/settings.json"))).permissions.ask;
    assert.equal(rules.includes('"commit"'), choice === "always");
    assert.equal(ask.includes("Bash(git commit *)"), choice === "always");
    for (const action of ["push", "pr", "merge", "rebase"]) assert.ok(rules.includes('"' + action + '"'));
    assert.equal(readFileSync(file, "utf8"), original);
  }
  assert.equal(call("project", tempFolder(), "--no-git").status, 0);
  assert.equal(call("machine", "--agents", "codex", "--approvals", "push", "--dry-run").status, 0);
  assert.notEqual(call("machine", "--approvals", "all", "--approval", "commit=ask", "--dry-run").status, 0);
});

test("legacy approval lists retain omissions and multiple pending choices must all be answered", () => {
  const home = tempFolder();
  const file = join(home, "preferences.json");
  const call = (...args) => run([scaffold, ...args], { env: { ...process.env, KICKOFF_HOME: home } });
  writeFileSync(file, '{"approvals":["push","commit"]}');
  assert.equal(call("preferences", "save", "--approval", "commit=ask", "--approval", "pr=ask").status, 0);
  const saved = readFileSync(file, "utf8");
  assert.deepEqual(JSON.parse(saved).approvals, {
    commit: "ask", push: "always", pr: "ask", merge: "never", rebase: "never",
  });
  const root = tempFolder();
  assert.match(call("git", root, "--approval", "commit=never").stderr, /continuing: pr/);
  assert.equal(call("git", root, "--approval", "commit=never", "--approval", "pr=always", "--dry-run").status, 0);
  for (const value of ["unknown=ask", "commit=maybe", "commit=never=ask"]) {
    assert.notEqual(call("preferences", "save", "--approval", value).status, 0);
  }
  assert.equal(readFileSync(file, "utf8"), saved);
  writeFileSync(file, '{"approvals":{"commit":"ask"}}');
  assert.notEqual(call("git", root).status, 0);
  assert.ok(!existsSync(join(root, ".gitignore")));
});

test("both hosts share maintenance skills without an automatic installation hook", () => {
  const manifest = folder => JSON.parse(readFileSync(join(plugin, folder, "plugin.json")));
  const claude = manifest(".claude-plugin");
  const codex = manifest(".codex-plugin");
  assert.equal(claude.version, codex.version);
  assert.equal(claude.description, codex.description);
  assert.ok(!claude.hooks && !codex.hooks && !existsSync(join(plugin, "hooks/hooks.json")));
  for (const name of ["setup", "git", "machine", "check", "update", "rollback", "remove", "doctor", "profile", "template"]) {
    assert.ok(existsSync(join(plugin, codex.skills, name, "SKILL.md")));
  }
});

const metadata = ".kickoff/project.json";
const contents = (root, path) => readFileSync(join(root, path), "utf8");
function preview(scope, root, script = scaffold, options = {}) {
  const result = run([script, scope, root], options);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  const id = /--apply ([a-f0-9]{20})/.exec(result.stdout)?.[1];
  assert.ok(id, result.stdout);
  return [script, scope, root, "--apply", id];
}
function apply(args, options) {
  const result = run(args, options);
  assert.equal(result.status, 0, result.stdout + result.stderr);
}

test("metadata records project choices without shared contents or personal paths", () => {
  const root = tempFolder();
  mkdirSync(join(root, ".claude"));
  writeFileSync(join(root, ".claude/settings.json"), '{"model":"private-custom-setting"}');
  const args = [scaffold, "project", root, "--agents", "claude,codex", "--git", "--no-format", "--approvals", "push"];
  apply([...args, "--dry-run"]);
  assert.ok(!existsSync(join(root, ".kickoff")));
  apply(args);
  const text = contents(root, metadata);
  const state = JSON.parse(text);
  assert.equal(state.schema, 1);
  assert.equal(state.configurations.length, 1);
  assert.deepEqual(state.configurations[0].approvals, ["push"]);
  assert.match(state.files[".codex/rules/approval.rules"].sha256, /^[a-f0-9]{64}$/);
  assert.ok(!text.includes("private-custom-setting") && !text.includes(JSON.stringify(root).slice(1,-1)));
  apply(args);
  assert.equal(contents(root, metadata), text);
  assert.doesNotMatch(run([scaffold, "update", root]).stdout, /--apply/);
  const empty = tempFolder();
  apply([scaffold, "project", empty, "--agents", "codex"]);
  assert.deepEqual(JSON.parse(contents(empty, metadata)).configurations, [{ agents: ["codex"], git: false }]);
});

test("update uses recorded choices across releases and rollback restores exact bytes", () => {
  const root = projectWithHook("--types", "story,fix", "--approvals", "push");
  const next = tempFolder();
  for (const dir of ["scripts", "templates", ".claude-plugin"]) cpSync(join(plugin, dir), join(next, dir), { recursive: true });
  const script = join(next, "scripts/scaffold.mjs");
  const old = contents(root, metadata);
  const oldHook = contents(root, ".githooks/commit-msg");
  const manifest = JSON.parse(contents(next, ".claude-plugin/plugin.json"));
  manifest.version = "1.2.3";
  writeFileSync(join(next, ".claude-plugin/plugin.json"), JSON.stringify(manifest));
  writeFileSync(join(next, "templates/commit-msg"), contents(next, "templates/commit-msg") + "# updated\n");
  writeFileSync(join(next, "templates/approval.rules"), contents(next, "templates/approval.rules") + "# updated\n");
  const custom = join(root, ".github/hooks/approval-gate.mjs");
  writeFileSync(custom, "// local changes");
  const args = preview("update", root, script);
  assert.equal(contents(root, metadata), old);
  assert.equal(contents(root, ".githooks/commit-msg"), oldHook);
  assert.match(run([script, "update", root]).stdout, /custom.*approval-gate/);
  apply(args);
  assert.equal(JSON.parse(contents(root, metadata)).version, "1.2.3");
  assert.match(contents(root, ".githooks/commit-msg"), /types='story\|fix'[\s\S]*# updated/);
  assert.equal(readFileSync(custom, "utf8"), "// local changes");
  assert.equal(run([script, "verify", root]).status, 0);
  assert.doesNotMatch(contents(root, ".codex/rules/approval.rules"), /"commit"/);
  assert.doesNotMatch(run([script, "update", root]).stdout, /--apply/);
  apply(preview("rollback", root, script));
  assert.equal(contents(root, metadata), old);
  assert.equal(contents(root, ".githooks/commit-msg"), oldHook);
  assert.equal(readFileSync(custom, "utf8"), "// local changes");
});

test("removal restores merged settings and Git config and protects later user edits", () => {
  const root = tempFolder();
  git(root, "init", "-q");
  const settings = '{"model":"local","permissions":{"ask":["Bash(custom *)"]}}';
  mkdirSync(join(root, ".claude"));
  writeFileSync(join(root, ".claude/settings.json"), settings);
  writeFileSync(join(root, ".gitignore"), "private");
  writeFileSync(join(root, "AGENTS.md"), "owned by user");
  apply([scaffold, "project", root, "--no-git"]);
  apply([scaffold, "git", root]);
  const args = preview("remove", root);
  const file = join(root, ".gitignore");
  const generated = readFileSync(file, "utf8");
  writeFileSync(file, generated + "manual\n");
  assert.notEqual(run(args).status, 0);
  assert.ok(existsSync(join(root, ".githooks/commit-msg")));
  assert.match(contents(root, ".gitignore"), /manual/);
  writeFileSync(file, generated);
  writeFileSync(join(root, ".githooks/pre-push"), "manual");
  assert.notEqual(run(args).status, 0);
  rmSync(join(root, ".githooks/pre-push"));
  apply(args);
  assert.equal(contents(root, ".gitignore"), "private");
  assert.equal(contents(root, ".claude/settings.json"), settings);
  assert.equal(contents(root, "AGENTS.md"), "owned by user");
  assert.notEqual(git(root, "config", "--local", "--get", "core.hooksPath").status, 0);
  for (const path of [metadata, "CLAUDE.md", ".githooks/commit-msg", ".claude/hooks/approval-gate.mjs"]) {
    assert.ok(!existsSync(join(root, path)), path);
  }
});

test("legacy adoption never claims custom scripts or removes previously existing files", () => {
  const root = tempFolder();
  writeFileSync(join(root, "CLAUDE.md"), "@AGENTS.md\n");
  mkdirSync(join(root, ".githooks"));
  writeFileSync(join(root, ".githooks/commit-msg"), "custom");
  assert.notEqual(run([scaffold, "update", root]).status, 0);
  const args = [scaffold, "project", root, "--git", "--adopt"];
  apply([...args, "--dry-run"]);
  assert.ok(!existsSync(join(root, metadata)));
  apply(args);
  assert.deepEqual(Object.keys(JSON.parse(contents(root, metadata)).files), ["CLAUDE.md"]);
  assert.ok(!existsSync(join(root, ".gitignore")));
  const options = { env: { ...process.env, KICKOFF_HOME: tempFolder() } };
  assert.notEqual(run([scaffold, "remove", root], options).status, 0);
  const undo = preview("remove", root);
  assert.notEqual(run([...undo.slice(0, -1), "00000000000000000000"]).status, 0);
  apply(undo);
  assert.equal(contents(root, "CLAUDE.md"), "@AGENTS.md\n");
  assert.equal(contents(root, ".githooks/commit-msg"), "custom");
});

test("untrusted metadata and linked directories cannot redirect writes", () => {
  const root = tempFolder();
  const outside = tempFolder();
  symlinkSync(outside, join(root, ".claude"), "junction");
  assert.notEqual(run([scaffold, "project", root, "--no-git"]).status, 0);
  assert.ok(!existsSync(join(outside, "settings.json")));
  const other = tempFolder();
  apply([scaffold, "project", other]);
  const state = JSON.parse(contents(other, metadata));
  state.files["../other"] = state.files["CLAUDE.md"];
  writeFileSync(join(other, metadata), JSON.stringify(state));
  assert.notEqual(run([scaffold, "update", other]).status, 0);
});

test("failure after file creation restores the previous files and leaves no project record", () => {
  const root = tempFolder();
  git(root, "init", "-q");
  writeFileSync(join(root, ".gitignore"), "original");
  writeFileSync(join(root, ".git/config.lock"), "busy");
  const result = run([scaffold, "project", root, "--git"]);
  assert.notEqual(result.status, 0, result.stdout);
  assert.equal(contents(root, ".gitignore"), "original");
  for (const name of [metadata, ".gitattributes", ".githooks/commit-msg", "CLAUDE.md"]) {
    assert.ok(!existsSync(join(root, name)), name);
  }
  assert.equal(contents(root, ".git/config.lock"), "busy");
});

test("re-enabling hooks can be rolled back separately from the original setup", () => {
  const root = projectWithHook();
  git(root, "config", "--unset", "core.hooksPath");
  const original = contents(root, metadata);
  apply([scaffold, "project", root, "--git"]);
  apply(preview("rollback", root));
  assert.equal(contents(root, metadata), original);
  assert.notEqual(git(root, "config", "--local", "--get", "core.hooksPath").status, 0);
});

test("recovery history is kept outside the project", () => {
  const root = tempFolder();
  const env = { ...process.env, KICKOFF_HOME: join(root, "local") };
  const result = run([scaffold, "project", root, "--no-git"], { env });
  assert.notEqual(result.status, 0);
  assert.ok(!existsSync(join(root, "local")));
  assert.ok(!existsSync(join(root, "CLAUDE.md")));
});

const diagnostics = join(plugin, "scripts/diagnostics.mjs");
function diagnose(mode, root, overrides = {}) {
  const home = tempFolder();
  const env = { ...process.env, KICKOFF_HOME: home, CLAUDE_CONFIG_DIR: join(home, "claude"),
    CODEX_HOME: join(home, "codex"), ...overrides };
  const result = run([diagnostics, mode, root, "--json"], { env });
  assert.ok([0, 1].includes(result.status), result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.mode, mode);
  assert.equal(result.status, report.summary.warning || report.summary.critical ? 1 : 0);
  return { ...report, codes: report.findings.map(item => item.code) };
}

test("doctor distinguishes unavailable optional agents and invalid preferences without writing", () => {
  const root = tempFolder();
  const home = tempFolder();
  writeFileSync(join(home, "preferences.json"), '{"agents":["codex"]}');
  const report = diagnose("doctor", root, { KICKOFF_HOME: home, PATH: "" });
  assert.ok(report.codes.includes("preferences.valid"));
  assert.equal(report.findings.find(item => item.code === "path.copilot").severity, "info");
  assert.equal(report.findings.find(item => item.code === "path.codex").severity, "review");
  assert.ok(report.codes.includes("git.path"));
  assert.equal(report.summary.critical + report.summary.warning, 0);
  assert.ok(!existsSync(join(root, ".kickoff")) && !existsSync(join(home, "history")));
  writeFileSync(join(home, "preferences.json"), '{"agents":["private-agent-name"]}');
  const invalid = diagnose("doctor", root, { KICKOFF_HOME: home });
  assert.ok(invalid.codes.includes("preferences.invalid"));
  assert.ok(!JSON.stringify(invalid).includes("private-agent-name"));
  assert.ok(!diagnose("check", root, { KICKOFF_HOME: home }).codes.includes("preferences.invalid"));
});

test("doctor checks hook activation without executing any project files", () => {
  const root = projectWithHook("--agents", "claude,codex", "--approvals", "push");
  const original = contents(root, metadata);
  const result = diagnose("doctor", root);
  assert.ok(result.codes.includes("hook.path"), JSON.stringify(result));
  assert.ok(result.codes.includes("approval.reference"));
  assert.equal(result.summary.critical + result.summary.warning, 0);
  writeFileSync(join(root, ".githooks/commit-msg"), "#!/bin/sh\ntouch SHOULD_NOT_EXIST\n");
  assert.ok(diagnose("check", root).codes.includes("managed.custom"));
  assert.ok(!existsSync(join(root, "SHOULD_NOT_EXIST")));
  git(root, "config", "--unset", "core.hooksPath");
  assert.ok(diagnose("doctor", root).codes.includes("hook.inactive"));
  rmSync(join(root, ".codex/rules/approval.rules"));
  const broken = diagnose("check", root);
  assert.equal(broken.findings[0].code, "managed.missing");
  assert.equal(broken.findings[0].severity, "critical");
  assert.equal(contents(root, metadata), original);
  assert.ok(!existsSync(join(root, ".codex/rules/approval.rules")));
});

test("check locates stale instructions, bilingual conflicts and duplicates without echoing content", () => {
  const root = tempFolder();
  const repeated = "This is a repeated instruction long enough to matter in the shared project guidance.";
  const secret = "sample" + "X".repeat(26);
  writeFileSync(join(root, "AGENTS.md"), [
    "Ask for approval before every push.", repeated, "Run `npm run stale` to test.", "[local](missing.md)",
    "token = " + secret, "node gone.mjs", "node example.mjs", "[external](https://example.com)",
  ].join("\n"));
  writeFileSync(join(root, "CLAUDE.md"), "Haz push sin permiso.\n" + repeated);
  writeFileSync(join(root, "package.json"), '{"scripts":{"test":"node example.mjs"}}');
  writeFileSync(join(root, "example.mjs"), "throw Error('must never execute')");
  const report = diagnose("check", root);
  for (const id of ["secret", "link", "command", "script", "conflict", "duplicate", "import"]) {
    assert.equal(report.codes.filter(code => code === "instructions." + id).length, 1, id);
  }
  assert.equal(report.findings[0].line, 5);
  assert.equal(report.findings[0].file, "AGENTS.md");
  for (const text of [secret, repeated, root, "gone.mjs"]) assert.ok(!JSON.stringify(report).includes(text));
  assert.ok(!run([diagnostics, "check", root]).stdout.includes(secret));
});

test("check handles intentional omissions, relative imports and scoped references", () => {
  const root = tempFolder();
  apply([scaffold, "git", root, "--no-format", "--agents", "codex", "--approvals", "push"]);
  const report = diagnose("check", root);
  assert.equal(report.summary.warning + report.summary.critical, 0);
  assert.ok(!report.codes.includes("instructions.missing"));
  mkdirSync(join(root, ".claude"));
  writeFileSync(join(root, ".claude/CLAUDE.md"), "@../AGENTS.md\n[guide](../guide.md)");
  writeFileSync(join(root, "guide.md"), "ok");
  writeFileSync(join(root, "AGENTS.md"), "Review the work. Push without approval.");
  const audit = diagnose("check", root);
  assert.ok(audit.codes.includes("instructions.policy"));
  for (const id of ["import", "link", "verification"]) assert.ok(!audit.codes.includes("instructions." + id));
});

test("diagnostics skip unsafe files, reject invalid metadata and distinguish usage errors", () => {
  const root = tempFolder();
  const outside = tempFolder();
  writeFileSync(join(outside, "CLAUDE.md"), "token=exampleabcdefghijk");
  symlinkSync(outside, join(root, ".claude"), "junction");
  mkdirSync(join(root, ".kickoff"));
  writeFileSync(join(root, metadata), '{"schema":10}');
  const report = diagnose("check", root);
  assert.ok(report.codes.includes("file.skipped") && report.codes.includes("metadata.invalid"));
  assert.ok(!report.codes.includes("instructions.secret"));
  assert.equal(run([diagnostics, "check", root, "--apply"]).status, 2);
  assert.equal(run([diagnostics, "doctor", join(root, "missing")]).status, 2);
});

test("check finds invalid and disconnected agent hooks and can run without Git", () => {
  const root = tempFolder();
  apply([scaffold, "project", root, "--git", "--no-format", "--agents", "claude,copilot"]);
  writeFileSync(join(root, ".claude/settings.json"), "{}");
  writeFileSync(join(root, ".github/hooks/approval-gate.json"), "{bad");
  const report = diagnose("check", root, { PATH: "" });
  assert.ok(report.codes.includes("settings.invalid"));
  assert.ok(report.codes.includes("approval.unwired"));
  assert.ok(!report.codes.includes("git.path"));
});

test("doctor detects broken approval code without running it or exposing syntax errors", () => {
  const root = tempFolder();
  apply([scaffold, "git", root, "--no-format"]);
  const file = join(root, ".claude/hooks/approval-gate.mjs");
  writeFileSync(file, "process.exit(1);");
  assert.ok(!diagnose("doctor", root).codes.includes("approval.syntax"));
  writeFileSync(file, "const privateValue = ;");
  writeFileSync(join(root, ".codex/rules/approval.rules"), "# removed");
  const report = diagnose("doctor", root);
  assert.ok(report.codes.includes("approval.syntax"));
  assert.ok(report.findings.some(item => item.code === "approval.rules" && item.severity === "warning"));
  assert.ok(!JSON.stringify(report).includes("privateValue"));
});

function libraryFixture() {
  const home = tempFolder();
  const options = { env: { ...process.env, KICKOFF_HOME: home } };
  const call = (...args) => run([scaffold, ...args], options);
  const ok = (...args) => {
    const result = call(...args);
    assert.equal(result.status, 0, result.stderr + result.stdout);
    return result.stdout;
  };
  return { home, options, call, ok };
}

test("profiles preserve ask decisions, override per project and support safe edits", () => {
  const { home, call, ok } = libraryFixture();
  ok("preferences", "save", "--agents", "codex", "--approval", "commit=ask");
  const original = contents(home, "preferences.json");
  const create = ["profile", "create", "campaign", "--profile", "ttrpg"];
  ok(...create, "--dry-run");
  assert.ok(!existsSync(join(home, "profiles")));
  ok(...create);
  assert.notEqual(call(...create).status, 0);
  assert.match(ok("profile", "show", "campaign"), /"commit": "ask"/);
  assert.match(ok("profile", "list"), /campaign/);
  const project = tempFolder();
  const args = ["project", project, "--profile", "campaign"];
  assert.match(call(...args).stderr, /Ask the user/);
  assert.ok(!existsSync(join(project, metadata)));
  ok(...args, "--approval", "commit=never", "--agents", "claude");
  assert.match(contents(project, ".githooks/commit-msg"), /session\|lore/);
  assert.ok(!existsSync(join(project, ".codex")));
  const before = contents(project, metadata);
  assert.doesNotMatch(before, /campaign/);
  ok("profile", "edit", "campaign", "--no-git");
  assert.equal(JSON.parse(contents(home, "profiles/campaign.json")).settings.git, false);
  ok("profile", "remove", "campaign", "--dry-run");
  assert.ok(existsSync(join(home, "profiles/campaign.json")));
  ok("profile", "remove", "campaign");
  assert.notEqual(call("profile", "show", "campaign").status, 0);
  assert.doesNotMatch(ok("update", project), /--apply/);
  assert.equal(contents(project, metadata), before);
  assert.equal(contents(home, "preferences.json"), original);
});

test("suggestions use top-level markers, allow multiple matches and never change defaults", () => {
  const { home, ok } = libraryFixture();
  const root = tempFolder();
  assert.deepEqual(JSON.parse(ok("profile", "suggest", root)).matches, []);
  mkdirSync(join(root, "sesiones"));
  writeFileSync(join(root, "private.bib"), "not copied");
  ok("profile", "create", "study", "--kind", "research");
  ok("template", "create", "notes", "--kind", "ttrpg", "--blocks", "spoilers");
  const result = JSON.parse(ok("profile", "suggest", root));
  assert.deepEqual(result.matches.sort(), ["research", "ttrpg"]);
  assert.ok(result.profiles.some(item => item.name === "study"));
  assert.equal(result.templates[0].name, "notes");
  assert.doesNotMatch(JSON.stringify(result), /private/);
  assert.ok(!existsSync(join(root, ".kickoff")) && !existsSync(join(home, "preferences.json")));
});

test("portable export only uses approved settings and does not carry source approval decisions", () => {
  const { home, call, ok } = libraryFixture();
  const source = tempFolder();
  ok("project", source, "--git", "--agents", "copilot", "--approvals", "none", "--types", "privatecode,fix", "--multiline");
  writeFileSync(join(source, "AGENTS.md"), "private-name and sensitive instructions");
  writeFileSync(join(source, ".env"), "private-name");
  const args = ["template", "export", "paper", source, "--kind", "research", "--blocks", "sources,originals"];
  assert.match(ok(...args, "--dry-run"), /omitted/);
  assert.ok(!existsSync(join(home, "templates")));
  ok(...args);
  const saved = contents(home, "templates/paper.json");
  assert.doesNotMatch(saved, /private|copilot|approvals|agents|sha256|history/);
  assert.equal(JSON.parse(saved).settings.singleLine, false);
  assert.notEqual(call(...args).status, 0);
  ok("preferences", "save", "--agents", "codex", "--approval", "commit=ask");
  const root = tempFolder();
  const use = ["template", "apply", "paper", root];
  assert.notEqual(call(...use).status, 0);
  assert.match(ok(...use, "--approval", "commit=always", "--dry-run"), /Cite sources/);
  assert.ok(!existsSync(join(root, metadata)));
  ok(...use, "--approval", "commit=always");
  assert.ok(existsSync(join(root, ".codex/rules/approval.rules")));
  assert.ok(!existsSync(join(root, "AGENTS.md")));
  assert.match(contents(root, ".githooks/commit-msg"), /single_line='no'/);
  assert.doesNotMatch(contents(root, metadata), /paper|privatecode|copilot/);
  const other = tempFolder();
  ok("project", other, "--template", "paper", "--profile", "research");
  assert.ok(!existsSync(join(other, ".githooks")));
  const third = tempFolder();
  ok("project", third, "--template", "paper", "--profile", "research", "--git", "--format", "--approval", "commit=never");
  assert.ok(existsSync(join(third, ".githooks/commit-msg")));
});

test("a template starter is optional, never replaces instructions and supports rollback", () => {
  const { home, ok, options, call } = libraryFixture();
  ok("template", "create", "article", "--profile", "documentation", "--blocks", "editorial,privacy");
  assert.match(ok("template", "show", "article"), /Review the final document/);
  const root = tempFolder();
  const use = ["template", "apply", "article", root, "--write-guide"];
  ok(...use);
  const guide = contents(root, "AGENTS.md");
  assert.match(guide, /Review the final document/);
  assert.doesNotMatch(ok(...use), /create /);
  writeFileSync(join(root, "AGENTS.md"), "manually changed");
  assert.notEqual(call("rollback", root).status, 0);
  writeFileSync(join(root, "AGENTS.md"), guide);
  apply(preview("rollback", root, scaffold, options), options);
  assert.ok(!existsSync(join(root, "AGENTS.md")));
  writeFileSync(join(root, "AGENTS.md"), "my own instructions");
  assert.match(ok(...use), /differs/);
  assert.equal(contents(root, "AGENTS.md"), "my own instructions");
  ok("template", "remove", "article");
  assert.ok(!existsSync(join(home, "templates/article.json")));
});

test("library rejects unsafe names, corrupt data and side effects outside project scope", () => {
  const { home, call, ok } = libraryFixture();
  for (const name of ["../escape", "a/b", "con", "aux", "test.json", "A", "development"]) {
    assert.notEqual(call("profile", "create", name).status, 0);
  }
  assert.notEqual(call("profile", "remove", "research").status, 0);
  assert.notEqual(call("template", "create", "unsafe", "--blocks", "shell").status, 0);
  assert.notEqual(call("machine", "--profile", "development", "--approvals", "all", "--dry-run").status, 0);
  assert.notEqual(call("preferences", "save", "--profile", "research").status, 0);
  ok("template", "create", "broken", "--blocks", "tests");
  const file = join(home, "templates/broken.json");
  const data = JSON.parse(readFileSync(file, "utf8"));
  data.settings.approvals = [];
  writeFileSync(file, JSON.stringify(data));
  const root = tempFolder();
  assert.notEqual(call("project", root, "--template", "broken").status, 0);
  assert.ok(!existsSync(join(root, metadata)));
  assert.match(ok("template", "list"), /invalid/);
  const external = tempFolder();
  symlinkSync(external, join(home, "profiles"), "junction");
  assert.notEqual(call("profile", "create", "outside").status, 0);
  assert.ok(!existsSync(join(external, "outside.json")));
});

test("template export requires explicit selection for mixed project histories", () => {
  const { ok, call } = libraryFixture();
  const root = tempFolder();
  const args = ["template", "export", "mixed", root];
  assert.notEqual(call(...args).status, 0);
  ok("project", root, "--no-git");
  ok("git", root, "--approvals", "push");
  assert.match(call(...args).stderr, /--config/);
  assert.notEqual(call(...args, "--config", "10").status, 0);
  assert.match(ok(...args, "--config", "1"), /"git": true/);
});
