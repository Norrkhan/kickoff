// Run from the plugin folder: node --test tests/enforcement.test.mjs
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
  assert.match(answer("not json"), /"ask"/);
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
  const result = run([scaffold, "project", root, ...options]);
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
  run([scaffold, "project", root, "--dry-run"]);
  assert.ok(!existsSync(join(root, ".githooks")) && !existsSync(join(root, ".gitignore")));
  run([scaffold, "project", root]);
  assert.doesNotMatch(run([scaffold, "project", root]).stdout, /create|merge|differs/);
});
test("existing files are merged or left alone, never replaced", () => {
  const root = tempFolder();
  execFileSync("git", ["init", "-q", root]);
  mkdirSync(join(root, ".claude"));
  writeFileSync(join(root, ".claude", "settings.json"), '{"model":"opus","permissions":{"ask":["Bash(rm *)"],"allow":["Bash(ls)"]}}');
  writeFileSync(join(root, "CLAUDE.md"), "my notes\n");
  writeFileSync(join(root, ".git", "hooks", "pre-commit"), "#!/bin/sh\n");
  const { stdout } = run([scaffold, "project", root]);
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
  assert.equal(run([scaffold, "machine"], { env }).status, 0);
  assert.equal(JSON.parse(readFileSync(join(env.CLAUDE_CONFIG_DIR, "settings.json"), "utf8")).theme, "dark");
  assert.equal(readFileSync(join(env.CLAUDE_CONFIG_DIR, "settings.json.before-kickoff"), "utf8"), '{"theme":"dark"}');
  const { command } = JSON.parse(readFileSync(join(env.COPILOT_HOME, "hooks", "approval-gate.json"), "utf8")).hooks.preToolUse[0];
  const result = spawnSync(command, { shell: true, encoding: "utf8", input: '{"toolName":"bash","toolArgs":{"command":"git push"}}' });
  assert.match(result.stdout, /"ask"/, result.stderr);
  assert.ok(existsSync(join(env.CODEX_HOME, "rules", "kickoff-approval.rules")));
});
