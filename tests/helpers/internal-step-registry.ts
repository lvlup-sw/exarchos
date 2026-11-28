/**
 * A registry module mock for suites that drive an internal step of settle through the real dispatcher.
 * The dispatcher validates each action against the registry, and the internal steps are not registered.
 * Such a suite reads the registry with the internal step table added, so the dispatcher admits the step as settle admits a leaf.
 * The CLI and MCP adapters still refuse a step name with its retired row, because they read the retired table first.
 */
import type * as Registry from '../../src/registry.js';

/** The registry module with the internal steps visible to the dispatcher and to each registry lookup. */
export function withInternalStepRegistry(actual: typeof Registry): typeof Registry {
  return {
    ...actual,
    getFullRegistry: () => actual.withInternalSteps(actual.getFullRegistry()),
    findActionInRegistry: actual.findStepOrAction,
  };
}
