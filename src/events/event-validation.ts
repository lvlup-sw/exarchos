/**
 * Event-data validation keeps historical type-only contracts separate from versioned row contracts.
 * Generic writers also enforce caller admission before they discard raw envelope metadata.
 */
import { z } from 'zod';
import { WorkflowTypeSchema } from '../workflow/schemas.js';
import { EVENT_DATA_SCHEMAS, WorkflowStartedData, WorkflowStartedV11Data, WORKFLOW_STARTED_SCHEMA_VERSION, type EventType } from './schemas.js';

/** The per-type data schemas keyed by event type. Mutable at runtime: `registerEventType` adds entries. */
export type EventDataSchemaRegistry = Partial<Record<EventType, z.ZodSchema>>;

/**
 * Thrown when the schema registry resolves zero schemas. An empty registry
 * passes every payload, so it is a wiring failure and not a valid state.
 */
export class EmptySchemaRegistryError extends Error {
  constructor(eventType: string) {
    super(
      `Event-data schema registry resolved zero schemas while validating '${eventType}'. ` +
        'An empty registry cannot validate anything; this is a wiring failure, not a clean pass.',
    );
    this.name = 'EmptySchemaRegistryError';
  }
}

/**
 * Validate one event's `data` against the schema registered for its type.
 *
 * Throws `ZodError` on a schema violation and `EmptySchemaRegistryError` when the
 * registry is empty. The emptiness check runs first. An event type with no
 * schema passes, and an absent `data` passes.
 *
 * The function discards the parse result, because a persisted parse result loses unknown keys.
 */
export function validateEventData(
  eventType: EventType,
  data: unknown,
  registry: EventDataSchemaRegistry = EVENT_DATA_SCHEMAS,
): void {
  if (Object.keys(registry).length === 0) {
    throw new EmptySchemaRegistryError(eventType);
  }
  if (data === undefined) return;

  const dataSchema = registry[eventType];
  if (dataSchema === undefined) return;

  dataSchema.parse(data);
}

/** Row context selects the complete versioned start contract. */
export interface EventRowData {
  readonly type: string;
  readonly schemaVersion?: unknown;
  readonly data?: unknown;
}

/** Legacy extras have no phase authority and do not need parsing. */
export function recordedInitialPhaseOf(row: EventRowData): string | undefined {
  if (row.type !== 'workflow.started' || row.schemaVersion !== WORKFLOW_STARTED_SCHEMA_VERSION) return undefined;
  return WorkflowStartedV11Data.parse(row.data).initialPhase;
}

/** Validate a row without changing the legacy data-only registry contract. */
export function validateEventRowData(row: EventRowData, registry: EventDataSchemaRegistry = EVENT_DATA_SCHEMAS): void {
  if (row.type === 'workflow.started' && row.schemaVersion === WORKFLOW_STARTED_SCHEMA_VERSION) {
    WorkflowStartedV11Data.parse(row.data);
    return;
  }
  validateEventData(row.type as EventType, row.data, registry);
}

const GenericStartedData = WorkflowStartedData.extend({ workflowType: WorkflowTypeSchema });
