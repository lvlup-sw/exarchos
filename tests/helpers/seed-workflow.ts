/**
 * Test-only seeding of a workflow stream. It appends the start, patch and transition rows through the store appender.
 *
 * The generic writers (workflow init, update and transition, event append and batch append) are retired.
 * A test whose subject is a kept surface uses this module to set up the stream before it calls that surface.
 * The rows have the shape that the retired writers stored, so the workflow-state fold reads them as before.
 * Tests can explicitly write a legacy document fixture to check read compatibility.
 *
 * No module under `src/` or `tools/` imports this module.
 * The process tier runs under Node, and the state store reaches the SQLite backend.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { buildEvent } from '../../src/events/event-factory.js';
import { workflowStateProjection } from '../../src/projections/views/workflow-state-projection.js';
import type { WorkflowEvent } from '../../src/events/schemas.js';
import { EventStore } from '../../src/events/store.js';
import type { WorkflowState } from '../../src/workflow/types.js';

/** One row that a test appends as setup: its type and its data, with optional envelope fields. */
export type SeedEvent = Partial<Omit<WorkflowEvent, 'sequence' | 'streamId'>> & { readonly type: string };

/** The options of a start row. The default phase attempt id is a fixed value of the stream. */
export interface SeedStartOptions {
  readonly workflowType: string;
  readonly synthesisPolicy?: 'always' | 'never' | 'on-request';
  readonly repoRoot?: string;
  readonly phaseAttemptId?: string;
  readonly timestamp?: string;
  /** When given, seed a legacy disk fixture beside the event log. */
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
 * With `stateDir`, it writes a legacy disk fixture from the same row.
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
    await seedStateDocument(options.stateDir, featureId, eventStore);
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

/** Writes an explicit legacy document fixture for tests of the read-only legacy surface. */
export async function seedLegacyStateFile(
  stateDir: string,
  featureId: string,
  workflowType: string,
  extra: Readonly<Record<string, unknown>> = {},
): Promise<{ stateFile: string }> {
  const start = buildEvent(featureId, 1, { type: 'workflow.started', data: { featureId, workflowType } });
  const initial = workflowStateProjection.apply(workflowStateProjection.init(), start);
  const stateFile = path.join(stateDir, `${featureId}.state.json`);
  await mkdir(stateDir, { recursive: true });
  await writeFile(stateFile, JSON.stringify({ ...initial, ...extra }), { flag: 'wx' });
  return { stateFile };
}

/** Reads a legacy disk fixture so a test can compare its bytes or fields. */
export async function readLegacyStateFile(stateFile: string): Promise<WorkflowState> {
  return JSON.parse(await readFile(stateFile, 'utf-8')) as WorkflowState;
}

/** Seeds a legacy file from the canonical fold for tests that request a file. */
export async function seedStateDocument(stateDir: string, featureId: string, eventStore: EventStore): Promise<void> {
  const rows = await eventStore.query(featureId);
  const state = rows.reduce(workflowStateProjection.apply, workflowStateProjection.init());
  await mkdir(stateDir, { recursive: true });
  await writeFile(path.join(stateDir, `${featureId}.state.json`), JSON.stringify(state));
}

/**
 * Seeds a whole stream: the start row, then the patch row, then one transition row for each next phase in `phases`.
 * The first entry of `phases` is the phase that the start row gives, and each later entry is the target of one move.
 * With `stateDir`, it also seeds a legacy disk fixture.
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
 * Opens a file-backed event store on a state directory and runs `seed` on it, for a process test that spawns the packaged binary.
 * The process tier runs under Node, so the store has no SQLite backend. The binary reads the seeded rows of the directory when it starts.
 * It closes the store before it returns, so a spawned binary can open the directory next.
 */
export async function withSeedStore(stateDir: string, seed: (store: EventStore) => Promise<void>): Promise<void> {
  const store = new EventStore(stateDir);
  await store.initialize();
  try {
    await seed(store);
  } finally {
    store.close();
  }
}
