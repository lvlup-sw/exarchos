/**
 * Registers a probe tool that the real dispatcher routes to, for a suite that mocks the registry module with `withProbeTools`.
 * Admission checks the contract of each probe action as the registry checks a built-in action.
 * The dispatcher loads the probe handler through its loader table, so the emission verifier and the ensures check run as for a built-in tool.
 */
import type { ToolResult } from '../../../src/format.js';
import { admitActionContract } from '../../../src/registry/annotations.js';
import { BUILTIN_TOOL_NAMES } from '../../../src/registry/tools.js';
import type { CompositeTool } from '../../../src/registry/types.js';
import { COMPOSITE_HANDLERS, COMPOSITE_HANDLER_LOADERS } from '../../../src/dispatch/core/dispatch.js';
import { PROBE_HANDLERS, PROBE_TOOLS, type ProbeActionHandler } from './state.js';

export { withProbeTools, type ProbeActionHandler } from './state.js';

/** True when `value` has the envelope shape of a tool result: a boolean `success` and one other envelope field. */
function isToolResult(value: unknown): value is ToolResult {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return typeof candidate.success === 'boolean'
    && ['data', 'error', 'warnings', '_meta', '_perf', '_eventHints', '_corrections'].some((key) => key in candidate);
}

/** The composite handler of one probe tool. It routes the action field to the probe action handler. */
function probeCompositeHandler(toolName: string): (args: Record<string, unknown>) => Promise<ToolResult> {
  return async (args) => {
    const actionName = args.action;
    const handler = typeof actionName === 'string' ? PROBE_HANDLERS.get(toolName)?.get(actionName) : undefined;
    if (handler === undefined) {
      return { success: false, error: { code: 'UNKNOWN_ACTION', message: `Probe tool "${toolName}" has no handler for action "${String(actionName)}"` } };
    }
    const result = await handler(args);
    return isToolResult(result) ? result : { success: true, data: result };
  };
}

/** Registers a probe tool. It refuses a built-in name, a name that is already registered and an action with an invalid contract. */
export function registerProbeTool(tool: CompositeTool): void {
  if (BUILTIN_TOOL_NAMES.has(tool.name)) throw new Error(`Cannot register probe tool "${tool.name}": collides with built-in tool name`);
  if (PROBE_TOOLS.some((registered) => registered.name === tool.name)) throw new Error(`Cannot register probe tool "${tool.name}": already registered`);
  for (const action of tool.actions) admitActionContract(action, tool.name);
  PROBE_TOOLS.push(tool);
  COMPOSITE_HANDLER_LOADERS[tool.name] = async () => probeCompositeHandler(tool.name);
}

/** Sets the handler of one probe action. */
export function setProbeActionHandler(toolName: string, actionName: string, handler: ProbeActionHandler): void {
  const actions = PROBE_HANDLERS.get(toolName) ?? new Map<string, ProbeActionHandler>();
  actions.set(actionName, handler);
  PROBE_HANDLERS.set(toolName, actions);
}

/** Removes one probe tool, its handlers and its loaded composite handler. */
export function unregisterProbeTool(toolName: string): void {
  const index = PROBE_TOOLS.findIndex((tool) => tool.name === toolName);
  if (index !== -1) PROBE_TOOLS.splice(index, 1);
  PROBE_HANDLERS.delete(toolName);
  delete COMPOSITE_HANDLER_LOADERS[toolName];
  delete COMPOSITE_HANDLERS[toolName];
}

/** Removes every probe tool. */
export function clearProbeTools(): void {
  for (const tool of [...PROBE_TOOLS]) unregisterProbeTool(tool.name);
}
