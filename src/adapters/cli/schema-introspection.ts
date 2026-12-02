import { zodToJsonSchema } from '../../utils/json-schema.js';
import { getActions } from '../../registry.js';
import { serializeEventCatalog } from '../../events/schemas.js';
import type { EventCatalog } from '../../events/schemas.js';

/** Accepts a verb name and returns its input and output schemas. */
export function resolveCliActionSchemas(ref: string) {
  const action = getActions().find((entry) => entry.name === ref);
  if (action === undefined) {
    throw new Error(`Unknown verb "${ref}". Run remit --json to list commands.`);
  }
  return {
    actionId: action.name,
    inputSchema: zodToJsonSchema(action.schema),
    outputSchema: zodToJsonSchema(action.outputSchema),
  };
}

/** Resolves a verb name to the JSON Schema of its input. */
export function resolveSchemaRef(ref: string): Record<string, unknown> {
  const action = getActions().find((entry) => entry.name === ref);
  if (action === undefined) {
    throw new Error(
      `Verb "${ref}" not found. Available: ${getActions().map((entry) => entry.name).join(', ')}`,
    );
  }
  return zodToJsonSchema(action.schema) as Record<string, unknown>;
}

/** Lists every public verb. */
export function listSchemas(): Array<{
  tool: string;
  hidden: boolean;
  actions: Array<{ name: string; description: string }>;
}> {
  return [{
    tool: 'remit',
    hidden: false,
    actions: getActions().map((action) => ({
      name: action.name,
      description: action.description,
    })),
  }];
}

export function resolveEmissionCatalog(): EventCatalog {
  return serializeEventCatalog();
}
