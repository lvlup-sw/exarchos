// GENERATED FILE — DO NOT EDIT. Regenerate via `npm run codegen:runtimes`.
// Source: content/harness/runtimes/*.yaml (validated against RuntimeMapSchema).
// Drift is enforced by `npm run runtimes:guard` (CI).
import type { RuntimeMap } from './types.js';

const RAW_RUNTIMES = [
  {
    "name": "generic",
    "capabilities": {},
    "skillsInstallPath": "~/.agents/skills",
    "detection": {
      "binaries": [],
      "envVars": []
    }
  },
  {
    "name": "claude",
    "capabilities": {},
    "skillsInstallPath": "~/.claude/skills",
    "detection": {
      "binaries": [
        "claude"
      ],
      "envVars": [
        "CLAUDECODE",
        "CLAUDE_CODE_ENTRYPOINT"
      ]
    }
  },
  {
    "name": "codex",
    "capabilities": {},
    "skillsInstallPath": "$HOME/.agents/skills",
    "detection": {
      "binaries": [
        "codex"
      ],
      "envVars": []
    }
  },
  {
    "name": "opencode",
    "capabilities": {
      "canonicalCommandAliases": true
    },
    "skillsInstallPath": "~/.config/opencode/skills",
    "commandsInstallPath": "~/.config/opencode/commands",
    "detection": {
      "binaries": [
        "opencode"
      ],
      "envVars": []
    }
  },
  {
    "name": "copilot",
    "capabilities": {},
    "skillsInstallPath": "~/.copilot/skills",
    "detection": {
      "binaries": [
        "copilot"
      ],
      "envVars": []
    }
  },
  {
    "name": "cursor",
    "capabilities": {},
    "skillsInstallPath": "~/.cursor/skills",
    "detection": {
      "binaries": [
        "cursor-agent",
        "cursor"
      ],
      "envVars": []
    }
  }
] as const;

/**
 * Deep-freeze a runtime map and any nested objects so the consumer
 * cannot mutate the embedded copy. `Object.freeze` is shallow, but the
 * shape is JSON-flat (objects + arrays + primitives), so a recursive
 * walk is sufficient.
 */
function deepFreeze<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;
  for (const key of Object.keys(value as Record<string, unknown>)) {
    deepFreeze((value as Record<string, unknown>)[key]);
  }
  return Object.freeze(value);
}

/**
 * Frozen array of validated `RuntimeMap` entries embedded into the
 * compiled binary. The bridge in
 * `src/lifecycle/install-skills-bridge.js`
 * prefers this array over reading `content/harness/runtimes/*.yaml` from disk so
 * `install-skills` works inside the single-file binary, where the
 * YAML directory does not ship.
 *
 * Sorted by canonical `REQUIRED_RUNTIME_NAMES` order, then any extras
 * alphabetically — see `tools/release/codegen-runtimes.ts` for the contract.
 */
export const EMBEDDED_RUNTIMES: readonly RuntimeMap[] = Object.freeze(
  RAW_RUNTIMES.map((r) => deepFreeze(r as unknown as RuntimeMap)),
) as readonly RuntimeMap[];

/**
 * Convenience lookup for a single embedded runtime by name. Returns
 * `undefined` when no embedded runtime matches — callers decide
 * whether to throw or fall back. Mirrors the `findRuntime()` helper
 * in `src/install/install-skills.ts` so call-site behavior is identical
 * regardless of whether the runtimes came from FS or the embedded
 * module.
 */
export function getEmbeddedRuntime(name: string): RuntimeMap | undefined {
  return EMBEDDED_RUNTIMES.find((r) => r.name === name);
}
