/**
 * Test-only seeding of a workflow stream. It appends the start, patch and transition rows through the store appender.
 *
 * The generic writers (workflow init, update and transition, event append and batch append) are retired.
 * A test whose subject is a kept surface uses this module to set up the stream before it calls that surface.
 * The rows have the shape that the retired writers stored, so the workflow-state fold reads them as before.
 * `seedStateDocument` folds the rows into the state document of the stream, as the retired init and update did.
 *
 * No module under `src/` or `tools/` imports this module.
 */
import path from 'node:path';

import type { WorkflowEvent } from '../../src/events/schemas.js';
import { EventStore } from '../../src/events/store.js';
import { SqliteBackend } from '../../src/storage/sqlite-backend.js';
import { STORE_DB_FILENAME } from '../../src/utils/paths.js';
import { CURRENT_ES_VERSION } from '../../src/workflow/handlers/shared.js';
import { configureStateStoreBackend, initStateFile, reconcileFromEvents } from '../../src/workflow/state-store.js';
import type { WorkflowType } from '../../src/workflow/types.js';

/** One row that a test appends as setup: its type and its data, with optional envelope fields. */
export type SeedEvent = Partial<Omit<WorkflowEvent, 'sequence' | 'streamId'>> & { readonly type: string };

/** The options of a start row. The default phase attempt id is a fixed value of the stream. */
export interface SeedStartOptions {
  readonly workflowType: string;
  readonly synthesisPolicy?: 'always' | 'never' | 'on-request';
  readonly repoRoot?: string;
  readonly phaseAttemptId?: string;
  readonly timestamp?: string;
  /** With a state directory, the start also writes the initial state document, as the retired init did. */
  readonly stateDir?: string;
}

/** The options of a whole seed: the start, an optional patch and an optional chain of phase moves. */
export interface SeedWorkflowOptions extends SeedStartOptions {
  readonly patch?: Readonly<Record<string, unknown>>;
  readonly phases?: readonly string[];
}

/**
 * Appends the `workflow.started` row of a stream with the idempotency key that the retired init used.
 * It also registers the stream in the streams table, as the retired init did. A test double with no streams table skips that step.
 * With `stateDir`, it writes the initial state document with the event sequence and the phase attempt id of the row.
 */
export async function seedWorkflowStart(eventStore: EventStore, featureId: string, options: SeedStartOptions): Promise<WorkflowEvent> {
  const event = await eventStore.append(
    featureId,
    {
      type: 'workflow.started',
      correlationId: featureId,
      source: 'workflow',
      ...(options.timestamp !== undefined ? { timestamp: options.timestamp } : {}),
      data: {
        featureId,
        workflowType: options.workflowType,
        ...(options.synthesisPolicy !== undefined ? { synthesisPolicy: options.synthesisPolicy } : {}),
        ...(options.repoRoot !== undefined ? { repoRoot: options.repoRoot } : {}),
        phaseAttemptId: options.phaseAttemptId ?? `phase-attempt:${featureId}`,
      },
    },
    { idempotencyKey: `${featureId}:workflow.started` },
  );
  (eventStore as Partial<EventStore>).registerStream?.(featureId, options.workflowType);
  if (options.stateDir !== undefined) {
    const extraFields: Record<string, unknown> = {
      _eventSequence: event.sequence,
      _esVersion: CURRENT_ES_VERSION,
      phaseAttemptId: event.data?.phaseAttemptId,
      ...(options.workflowType === 'oneshot' && options.synthesisPolicy !== undefined ? { oneshot: { synthesisPolicy: options.synthesisPolicy } } : {}),
    };
    await initStateFile(options.stateDir, featureId, options.workflowType as WorkflowType, extraFields);
  }
  return event;
}

/** Appends one `state.patched` row that sets each top-level field of `patch`. */
export async function seedPatch(eventStore: EventStore, featureId: string, patch: Readonly<Record<string, unknown>>): Promise<WorkflowEvent> {
  return eventStore.append(featureId, {
    type: 'state.patched',
    source: 'workflow',
    data: { featureId, fields: Object.keys(patch), patch: { ...patch } },
  });
}

/** Appends one `workflow.transition` row from `from` to `to`. */
export async function seedTransition(eventStore: EventStore, featureId: string, from: string, to: string): Promise<WorkflowEvent> {
  return eventStore.append(featureId, {
    type: 'workflow.transition',
    source: 'workflow',
    data: { featureId, from, to, trigger: 'seed' },
  });
}

/** Appends each row in order, one append for each row. It returns the stored rows. */
export async function seedEvents(eventStore: EventStore, featureId: string, events: readonly SeedEvent[]): Promise<WorkflowEvent[]> {
  const stored: WorkflowEvent[] = [];
  for (const event of events) stored.push(await eventStore.append(featureId, { ...event }));
  return stored;
}

/** Folds the stored rows of the stream into its state document. It creates the document from the start row when none exists. */
export async function seedStateDocument(stateDir: string, featureId: string, eventStore: EventStore): Promise<void> {
  await reconcileFromEvents(stateDir, featureId, eventStore);
}

/**
 * Seeds a whole stream: the start row, then the patch row, then one transition row for each next phase in `phases`.
 * The first entry of `phases` is the phase that the start row gives, and each later entry is the target of one move.
 * With `stateDir`, it writes the initial state document and then folds the later rows into it.
 */
export async function seedWorkflow(eventStore: EventStore, featureId: string, options: SeedWorkflowOptions): Promise<void> {
  await seedWorkflowStart(eventStore, featureId, options);
  const rowsAfterStart = options.patch !== undefined || (options.phases?.length ?? 0) > 1;
  if (options.patch !== undefined) await seedPatch(eventStore, featureId, options.patch);
  const phases = options.phases ?? [];
  for (let index = 1; index < phases.length; index += 1) {
    const from = phases[index - 1];
    const to = phases[index];
    if (from === undefined || to === undefined) continue;
    await seedTransition(eventStore, featureId, from, to);
  }
  if (options.stateDir !== undefined && rowsAfterStart) await seedStateDocument(options.stateDir, featureId, eventStore);
}

/**
 * Opens the SQLite store of a state directory, as the packaged binary reads it, and runs `seed` on it.
 * The state store uses the same backend while `seed` runs, so a state document is the `workflow_state` row.
 * It closes the store before it returns, so a spawned binary can open the directory next.
 */
export async function withSeedStore(stateDir: string, seed: (store: EventStore) => Promise<void>): Promise<void> {
  const backend = new SqliteBackend(path.join(stateDir, STORE_DB_FILENAME));
  backend.initialize();
  const store = new EventStore(stateDir, { backend });
  await store.initialize();
  configureStateStoreBackend(backend);
  try {
    await seed(store);
  } finally {
    configureStateStoreBackend(undefined);
    store.close();
    backend.close();
  }
}
