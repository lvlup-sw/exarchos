// GENERATED FILE — DO NOT EDIT. Regenerate via `npm run codegen:runtimes`.
// Source: content/harness/runtimes/*.yaml (validated against RuntimeMapSchema).
// Drift is enforced by `npm run runtimes:guard` (CI).
import type { RuntimeMap } from './types.js';

const RAW_RUNTIMES = [
  {
    "name": "generic",
    "capabilities": {
      "hasSubagents": false,
      "hasSlashCommands": false,
      "hooks": {
        "profile": "none",
        "canInjectContext": false,
        "sessionStartEvent": null,
        "sessionEndEvent": null
      },
      "hasSkillChaining": false,
      "mcpPrefix": "mcp__exarchos__"
    },
    "preferredFacade": "cli",
    "skillsInstallPath": "~/.agents/skills",
    "detection": {
      "binaries": [],
      "envVars": []
    },
    "placeholders": {
      "MCP_PREFIX": "mcp__exarchos__",
      "COMMAND_PREFIX": "",
      "EXARCHOS_CLI": "exarchos",
      "TASK_TOOL": "the agent's native subagent tool, or sequential execution when unavailable",
      "CHAIN": "[Invoke the exarchos:{{next}} skill with args: {{args}}]",
      "SPAWN_AGENT_CALL": "Use a native subagent for this task when available. Execute each task sequentially in the current session when no subagent tool is available.",
      "SUBAGENT_COMPLETION_HOOK": "native subagent completion notification or in-session checkpoint",
      "SUBAGENT_RESULT_API": "[Collect the native subagent result, or record the result in the current session.]"
    }
  },
  {
    "name": "claude",
    "capabilities": {
      "hasSubagents": true,
      "hasSlashCommands": true,
      "hooks": {
        "profile": "claude-json",
        "canInjectContext": true,
        "sessionStartEvent": "SessionStart",
        "sessionEndEvent": "SessionEnd",
        "subagentStopEvent": "SubagentStop"
      },
      "hasSkillChaining": true,
      "mcpPrefix": "mcp__plugin_exarchos_exarchos__"
    },
    "preferredFacade": "mcp",
    "skillsInstallPath": "~/.claude/skills",
    "detection": {
      "binaries": [
        "claude"
      ],
      "envVars": [
        "CLAUDECODE",
        "CLAUDE_CODE_ENTRYPOINT"
      ]
    },
    "placeholders": {
      "MCP_PREFIX": "mcp__plugin_exarchos_exarchos__",
      "COMMAND_PREFIX": "/exarchos:",
      "EXARCHOS_CLI": "exarchos",
      "TASK_TOOL": "Task",
      "CHAIN": "Skill({ skill: \"exarchos:{{next}}\", args: \"{{args}}\" })",
      "SPAWN_AGENT_CALL": "Task({\n  subagent_type: \"exarchos-{{agent}}\",\n  run_in_background: true,\n  description: \"{{description}}\",\n  prompt: \"{{prompt}}\"\n})\n",
      "SUBAGENT_COMPLETION_HOOK": "TeammateIdle hook",
      "SUBAGENT_RESULT_API": "TaskOutput({ task_id, block: true })"
    },
    "supportedCapabilities": {
      "fs:read": "native",
      "fs:write": "native",
      "shell:exec": "native",
      "subagent:spawn": "native",
      "subagent:completion-signal": "native",
      "subagent:start-signal": "native",
      "mcp:exarchos": "native",
      "mcp:exarchos:readonly": "native",
      "isolation:worktree": "native",
      "team:agent-teams": "native",
      "session:resume": "native"
    }
  },
  {
    "name": "codex",
    "capabilities": {
      "hasSubagents": true,
      "hasSlashCommands": true,
      "hooks": {
        "profile": "claude-json",
        "canInjectContext": true,
        "sessionStartEvent": "SessionStart",
        "sessionEndEvent": "Stop"
      },
      "hasSkillChaining": false,
      "mcpPrefix": "mcp__exarchos__"
    },
    "preferredFacade": "mcp",
    "skillsInstallPath": "$HOME/.agents/skills",
    "detection": {
      "binaries": [
        "codex"
      ],
      "envVars": []
    },
    "placeholders": {
      "MCP_PREFIX": "mcp__exarchos__",
      "COMMAND_PREFIX": "",
      "EXARCHOS_CLI": "exarchos",
      "TASK_TOOL": "spawn_agent",
      "CHAIN": "[Invoke the exarchos:{{next}} skill with args: {{args}}]",
      "SPAWN_AGENT_CALL": "spawn_agent({\n  agent_type: \"default\",\n  message: \"{{description}}\\n\\n{{prompt}}\"\n})\n",
      "SUBAGENT_COMPLETION_HOOK": "subagent completion signal (poll-based)",
      "SUBAGENT_RESULT_API": "wait_agent({ task_id })"
    },
    "supportedCapabilities": {
      "fs:read": "native",
      "fs:write": "native",
      "shell:exec": "native",
      "subagent:spawn": "native",
      "mcp:exarchos": "native",
      "mcp:exarchos:readonly": "native",
      "isolation:worktree": "advisory",
      "session:resume": "advisory"
    }
  },
  {
    "name": "opencode",
    "capabilities": {
      "hasSubagents": true,
      "hasSlashCommands": true,
      "hooks": {
        "profile": "opencode-plugin",
        "canInjectContext": false,
        "sessionStartEvent": "session.created",
        "sessionEndEvent": "session.idle"
      },
      "hasSkillChaining": false,
      "mcpPrefix": "mcp__exarchos__",
      "canonicalCommandAliases": true
    },
    "preferredFacade": "cli",
    "skillsInstallPath": "~/.config/opencode/skills",
    "commandsInstallPath": "~/.config/opencode/commands",
    "detection": {
      "binaries": [
        "opencode"
      ],
      "envVars": []
    },
    "placeholders": {
      "MCP_PREFIX": "mcp__exarchos__",
      "COMMAND_PREFIX": "/",
      "EXARCHOS_CLI": "exarchos",
      "TASK_TOOL": "Task",
      "CHAIN": "[Invoke the exarchos:{{next}} skill with args: {{args}}]",
      "SPAWN_AGENT_CALL": "Task({\n  subagent_type: \"{{agent}}\",\n  prompt: \"{{prompt}}\"\n})\n",
      "SUBAGENT_COMPLETION_HOOK": "inline (no completion hook — Task() reply returns synchronously)",
      "SUBAGENT_RESULT_API": "Task() reply (inline, no poll)"
    },
    "supportedCapabilities": {
      "fs:read": "native",
      "fs:write": "native",
      "shell:exec": "native",
      "subagent:spawn": "native",
      "mcp:exarchos": "native",
      "mcp:exarchos:readonly": "native",
      "isolation:worktree": "advisory",
      "session:resume": "advisory"
    }
  },
  {
    "name": "copilot",
    "capabilities": {
      "hasSubagents": true,
      "hasSlashCommands": true,
      "hooks": {
        "profile": "copilot-json",
        "canInjectContext": false,
        "sessionStartEvent": "sessionStart",
        "sessionEndEvent": "sessionEnd"
      },
      "hasSkillChaining": false,
      "mcpPrefix": "mcp__exarchos__"
    },
    "preferredFacade": "cli",
    "skillsInstallPath": "~/.copilot/skills",
    "detection": {
      "binaries": [
        "copilot"
      ],
      "envVars": []
    },
    "placeholders": {
      "MCP_PREFIX": "mcp__exarchos__",
      "COMMAND_PREFIX": "/",
      "EXARCHOS_CLI": "exarchos",
      "TASK_TOOL": "task",
      "CHAIN": "[Invoke the exarchos:{{next}} skill with args: {{args}}]",
      "SPAWN_AGENT_CALL": "task --agent {{agent}} '{{description}}: {{prompt}}'",
      "SUBAGENT_COMPLETION_HOOK": "subagent completion signal (poll-based)",
      "SUBAGENT_RESULT_API": "inline reply from task --agent (no separate collection API)"
    },
    "supportedCapabilities": {
      "fs:read": "native",
      "fs:write": "native",
      "shell:exec": "native",
      "subagent:spawn": "native",
      "mcp:exarchos": "native",
      "mcp:exarchos:readonly": "native",
      "isolation:worktree": "advisory",
      "session:resume": "advisory"
    }
  },
  {
    "name": "cursor",
    "capabilities": {
      "hasSubagents": true,
      "hasSlashCommands": false,
      "hooks": {
        "profile": "cursor-json",
        "canInjectContext": true,
        "sessionStartEvent": "sessionStart",
        "sessionEndEvent": "sessionEnd"
      },
      "hasSkillChaining": false,
      "mcpPrefix": "mcp__exarchos__"
    },
    "preferredFacade": "mcp",
    "skillsInstallPath": "~/.cursor/skills",
    "detection": {
      "binaries": [
        "cursor-agent",
        "cursor"
      ],
      "envVars": []
    },
    "placeholders": {
      "MCP_PREFIX": "mcp__exarchos__",
      "COMMAND_PREFIX": "",
      "EXARCHOS_CLI": "exarchos",
      "TASK_TOOL": "Task",
      "CHAIN": "[Invoke the exarchos:{{next}} skill with args: {{args}}]",
      "SPAWN_AGENT_CALL": "Task({\n  subagent_type: \"{{agent}}\",\n  description: \"{{description}}\",\n  prompt: \"{{prompt}}\"\n})\n",
      "SUBAGENT_COMPLETION_HOOK": "subagent completion signal (poll-based)",
      "SUBAGENT_RESULT_API": "Task() reply (inline)"
    },
    "supportedCapabilities": {
      "fs:read": "native",
      "fs:write": "native",
      "shell:exec": "native",
      "subagent:spawn": "native",
      "mcp:exarchos": "native",
      "mcp:exarchos:readonly": "native",
      "isolation:worktree": "advisory",
      "session:resume": "advisory"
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
