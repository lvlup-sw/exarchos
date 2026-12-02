/**
 * The state of the probe tools that a dispatch suite registers, and the registry module mock that shows them.
 * The registry is a closed command set, so a suite that needs an action of its own mocks the registry module with {@link withProbeTools}.
 * This module holds only type imports, so the mock factory can import it while the registry module loads.
 */
import type * as Registry from '../../../src/registry.js';

/** A handler of one probe action. A result that is not a tool result becomes the data of a success. */
export type ProbeActionHandler = (args: Record<string, unknown>) => Promise<unknown>;

/** The registered probe tools, in registration order. */
export const PROBE_TOOLS: Registry.CompositeTool[] = [];

/** The handler of each probe action, by tool name and then by action name. */
export const PROBE_HANDLERS = new Map<string, Map<string, ProbeActionHandler>>();

/** The registry module with the probe tools added to the full registry and to the action lookup. */
export function withProbeTools(actual: typeof Registry): typeof Registry {
  return {
    ...actual,
    getFullRegistry: () => [...actual.getFullRegistry(), ...PROBE_TOOLS],
    findActionInRegistry: (toolName: string, actionName?: string) => {
      const registered = actual.findActionInRegistry(toolName, actionName);
      if (registered !== undefined) return registered;
      if (actionName === undefined) {
        return PROBE_TOOLS.flatMap((tool) => tool.actions).find((action) => action.name === toolName);
      }
      return PROBE_TOOLS.find((tool) => tool.name === toolName)?.actions.find((action) => action.name === actionName);
    },
  };
}
