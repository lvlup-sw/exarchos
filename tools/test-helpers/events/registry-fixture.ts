/** Adds custom event declarations to test the catalog readers. */
import type { z } from 'zod';

import { assertWellFormedEventName } from '../../../src/events/event-name.js';
import type { EmissionSource } from '../../../src/events/event-registration.js';
import { EVENT_DATA_SCHEMAS, EVENT_EMISSION_REGISTRY, isBuiltInEventType } from '../../../src/events/schemas.js';
import type { EventEmissionSource } from '../../../src/events/schemas.js';

const eventSources: Record<string, EventEmissionSource> = EVENT_EMISSION_REGISTRY;
const eventSchemas: Record<string, z.ZodSchema> = EVENT_DATA_SCHEMAS;

/** Installs one test declaration and rejects names already in the catalog. */
export function registerEventType(name: string, options: { source: EmissionSource; schema?: z.ZodSchema }): void {
  assertWellFormedEventName(name);
  if (isBuiltInEventType(name)) throw new Error(`Cannot register '${name}': collides with built-in event type`);
  if (Object.hasOwn(eventSources, name)) throw new Error(`Cannot register '${name}': custom event type already registered`);

  eventSources[name] = options.source;
  if (options.schema !== undefined) eventSchemas[name] = options.schema;
}

/** Removes a test declaration and preserves the built-in catalog. */
export function unregisterEventType(name: string): void {
  if (isBuiltInEventType(name)) throw new Error(`Cannot unregister built-in event type: '${name}'`);
  delete eventSources[name];
  delete eventSchemas[name];
}
