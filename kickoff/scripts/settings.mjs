// SPDX-License-Identifier: GPL-3.0-or-later
export const actions = ["commit", "push", "pr", "merge", "rebase"];
export const modes = ["always", "never", "ask"];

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

export const defaults = {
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
