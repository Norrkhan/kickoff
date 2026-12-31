// SPDX-License-Identifier: GPL-3.0-or-later
import { dirname, relative, resolve, sep } from "node:path";

const credential = /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----|\b(?:gh[pousr]_|github_pat_|sk-)[\w-]{20,}|\b(?:api[_-]?key|password|token|secret)\s*[:=]\s*["']?[\w+/.-]{12,}/i;
const verification = /\b(test|tests|testing|lint|verify|validation|validate|review|check|pruebas?|validar|revisar|comprobar|verificar|revisión|comprobación)\b/i;

function localTarget(root, file, value) {
  if (!value || /^(?:[a-z]+:|[\\/#])|[<>`$*{}]/i.test(value)) return;
  const path = relative(root, resolve(root, dirname(file), value.split(/[?#]/)[0]));
  if (!path || path.startsWith("..") || path.includes(":")) return;
  return path.split(sep).join("/");
}

// Never return instruction text, commands, captured credentials or arbitrary link targets.
export function auditInstructions({ root, read, present, add }, state) {
  const files = ["AGENTS.md", "CLAUDE.md", ".claude/CLAUDE.md", ".github/copilot-instructions.md"];
  const docs = new Map(files.map(file => [file, read(file)]));
  const shared = docs.get("AGENTS.md");
  const imported = state?.files["CLAUDE.md"] || state?.configurations.some(config => !config.git) ||
    [...docs.entries()].some(([file, text]) => file.endsWith("CLAUDE.md") && /^@(?:\.\.?\/)?AGENTS\.md\s*$/m.test(text ?? ""));
  if (shared === null && imported) add("warning", "instructions.missing", "Check whether shared instructions are expected.", "AGENTS.md");
  if (shared === null && !imported) add("info", "instructions.absent", "No shared instructions found. Confirm whether this is a Git-only setup.");
  if (shared !== null && !verification.test(shared)) add("review", "instructions.verification", "Confirm how work is verified. Include a command or a concrete review step.", "AGENTS.md");
  const recorded = new Set(state?.configurations.flatMap(config => config.approvals ?? []));
  const seen = new Map();
  const policies = new Map();
  let scripts;
  for (const [file, text] of docs) {
    if (text === null) continue;
    const lines = text.trimEnd().split(/\r?\n/);
    if (!text.trim()) add("warning", "instructions.empty", "This instruction file is empty.", file);
    if (lines.length > 200) add("tip", "instructions.length", "Over 200 lines. Consider moving occasional guidance into references.", file);
    if (file.endsWith("CLAUDE.md") && shared !== null &&
        !lines.some(line => line.startsWith("@") && localTarget(root, file, line.slice(1).trim()) === "AGENTS.md")) {
      add("review", "instructions.import", "Confirm that Claude receives the shared instructions.", file);
    }
    let fenced = false;
    for (const [index, raw] of lines.entries()) {
      const line = raw.trim();
      const at = index + 1;
      if (credential.test(line)) {
        add("critical", "instructions.secret", "Possible credential. Inspect privately and rotate if genuine.", file, at);
        continue;
      }
      if (/^(```|~~~)/.test(line)) { fenced = !fenced; continue; }
      if (line.length > 4096) {
        add("review", "instructions.longline", "Long line skipped during detailed analysis.", file, at);
        continue;
      }
      if (!line) continue;
      if (!fenced) {
        const key = line.replace(/^[-*+]\s+/, "").replace(/\s+/g, " ").toLowerCase();
        if (key.length >= 40 && !key.startsWith("#")) {
          if (seen.has(key)) add("tip", "instructions.duplicate", "Possible duplication of " + seen.get(key) + ".", file, at);
          else seen.set(key, file + ":" + at);
        }
        for (const match of line.matchAll(/\]\(([^\s)]+)(?:\s+"[^"]*")?\)/g)) {
          const path = localTarget(root, file, match[1]);
          if (path && !present(path)) add("review", "instructions.link", "Check this local link. Its target is missing or could not be verified.", file, at);
        }
        const requireApproval = /(?:ask|approval|permission|autorizaci[oó]n|permiso|aprobaci[oó]n)/i.test(line);
        const skipApproval = /(?:without (?:approval|permission|asking)|do not ask|never ask|sin (?:permiso|preguntar|autorizaci[oó]n)|no preguntes)/i.test(line);
        if (requireApproval || skipApproval) {
          for (const action of ["commit", "push", "merge", "rebase"]) {
            if (!new RegExp("\\b" + action + "s?\\b", "i").test(line)) continue;
            if (skipApproval && recorded.has(action)) {
              add("review", "instructions.policy", "Compare " + action + " guidance with recorded approvals.", file, at);
            }
            const prior = policies.get(action);
            if (prior && prior.skip !== skipApproval) {
              add("review", "instructions.conflict", "Compare " + action + " approval guidance with " + prior.at + ".", file, at);
            } else if (!prior) policies.set(action, { skip: skipApproval, at: file + ":" + at });
          }
        }
      }
      const command = /(?:^|`|\$ )npm (?:run(?:-script)? )?([\w:.-]+)(?=\s|`|$)/.exec(line);
      if (command && (command[0].includes("npm run") || command[1] === "test") && present("package.json")) {
        if (scripts === undefined) {
          try { scripts = JSON.parse(read("package.json"))?.scripts ?? {}; }
          catch { scripts = null; add("warning", "package.invalid", "Cannot inspect npm scripts.", "package.json"); }
        }
        if (scripts && !Object.hasOwn(scripts, command[1])) add("review", "instructions.script", "This npm script is absent from the root package. Check the working directory.", file, at);
      }
      const script = /(?:^|`|\$ )(?:node|python3?|bash|sh) (?:--test )?["']?([\w./-]+\.(?:[cm]?js|py|sh))(?=\s|["'`]|$)/.exec(line);
      if (script && localTarget(root, "AGENTS.md", script[1]) && !present(script[1])) {
        add("review", "instructions.command", "Script not found from the project root. Confirm its path.", file, at);
      }
    }
  }
  if ([...docs.values()].some(text => text !== null)) add("info", "instructions.scope", "Reviewed root agent instructions statically. No commands from these files were executed.");
}
