/** Read one workflow and its event history without appending a row. */
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import { foldAttribution } from '../../attribution.js';
import { recordedCapsuleDiff } from '../../../workflow/capsule/capsule-diff.js';

import type { DispatchContext } from '../../../dispatch/core/dispatch.js';
import type { ToolResult } from '../../../format.js';
import { ExecutionSettledData, WorkflowPreparedData, type WorkflowEvent } from '../../../events/schemas.js';
import { AsOfSchema } from '../../../workflow/schemas.js';
import { boundEvents, type AsOfBound } from '../../cursor.js';
import { diffStates, parseStatePath, resolveStatePath } from '../../diff-states.js';
import { foldWorkflowState } from '../../guard-input/fold.js';
import { firstProjectionMatch, projectAt } from '../../rebuild.js';
import { workflowStateReducer } from '../../workflow-state/index.js';
import { followField } from './schema-fields.js';
import type { WorkflowStateView } from '../workflow-state-projection.js';
import { EnvelopeSchema } from '../../../contract/schemas/envelope.js';

/** Size of the `recentEvents` tail when the caller omits `limit`. The handler reads the full stream, and only this tail has a bound. */
const DEFAULT_RECENT_EVENTS = 20;

const PreparedVersionSchema = WorkflowPreparedData.pick({ capsuleVersion: true }).strip();
const LastSettlementSchema = ExecutionSettledData.pick({
  batchId: true,
  capsuleVersion: true,
  outcome: true,
  unresolvedTasks: true,
  findingCounts: true,
}).strip();

export const InspectQuerySchema = z.object({
  follow: followField.optional(),
  at: z.string().min(1).describe('Sequence or UTC ISO-8601 timestamp with milliseconds').optional(),
  diff: z.string().min(1).describe('Two sequence or timestamp bounds in the form a..b').optional(),
  firstWhen: z.string().min(1).describe(
    'First state where path=value. Use JSON or plain text for the value. Escape literal dots in paths with \\.',
  ).optional(),
  capsuleDiff: z.string().regex(/^[1-9]\d*\.\.[1-9]\d*$/u).describe('Two capsule versions in the form n..m').optional(),
}).refine(
  ({ follow, at, diff, firstWhen, capsuleDiff }) =>
    [follow === true, at !== undefined, diff !== undefined, firstWhen !== undefined, capsuleDiff !== undefined].filter(Boolean).length <= 1,
  { message: 'Choose one of --follow, --at, --diff, --first-when and --capsule-diff' },
);

function parseBound(text: string): AsOfBound | undefined {
  if (/^\d+$/u.test(text)) {
    const bound = { untilSequence: Number(text) };
    return AsOfSchema.safeParse(bound).success ? bound : undefined;
  }
  const bound = { untilTimestamp: text };
  return z.iso.datetime({ precision: 3 }).safeParse(text).success && AsOfSchema.safeParse(bound).success
    ? bound
    : undefined;
}

function parseDiff(text: string): { from: AsOfBound; to: AsOfBound } | undefined {
  const [left, right, extra] = text.split('..');
  if (!left || !right || extra !== undefined) return undefined;
  const from = parseBound(left);
  const to = parseBound(right);
  return from && to ? { from, to } : undefined;
}

function parsePredicate(text: string): { path: string; segments: string[]; equals: unknown } | undefined {
  const separator = text.indexOf('=');
  if (separator < 1) return undefined;
  const path = text.slice(0, separator);
  const segments = parseStatePath(path);
  if (segments === undefined) return undefined;
  const raw = text.slice(separator + 1);
  try {
    return { path, segments, equals: JSON.parse(raw) };
  } catch {
    return { path, segments, equals: raw };
  }
}

function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

/** Parse a positive integer (>= 1) from a number or numeric string (coerced flags). */
function optionalPosInt(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 1) return value;
  if (typeof value === 'string' && /^\d+$/.test(value)) {
    const n = Number(value);
    return n >= 1 ? n : undefined;
  }
  return undefined;
}

function invalidInput(message: string, expectedShape?: Record<string, unknown>): ToolResult {
  return {
    success: false,
    error: { code: 'INVALID_INPUT', message, ...(expectedShape ? { expectedShape } : {}) },
  };
}

/** Compact event-summary line for the `recentEvents` tail. */
interface EventSummary {
  readonly type: string;
  readonly timestamp: string;
  readonly sequence: number;
  readonly source?: string;
}

function summarizeEvent(event: WorkflowEvent): EventSummary {
  return {
    type: event.type,
    timestamp: event.timestamp,
    sequence: event.sequence,
    ...(typeof event.source === 'string' ? { source: event.source } : {}),
  };
}

/** The dispatch-boundary correlation tuple (#1291). */
interface CorrelationTuple {
  readonly operationId?: string;
  readonly correlationId?: string;
  readonly causationId?: string;
}

/** Returns the correlation tuple of the newest event that has a tuple field, or `undefined` when no event has one. */
function latestCorrelationTuple(events: readonly WorkflowEvent[]): CorrelationTuple | undefined {
  for (let i = events.length - 1; i >= 0; i--) {
    const ev = events[i];
    if (ev === undefined) continue;
    if (ev.operationId !== undefined || ev.correlationId !== undefined || ev.causationId !== undefined) {
      return {
        ...(ev.operationId !== undefined ? { operationId: ev.operationId } : {}),
        ...(ev.correlationId !== undefined ? { correlationId: ev.correlationId } : {}),
        ...(ev.causationId !== undefined ? { causationId: ev.causationId } : {}),
      };
    }
  }
  return undefined;
}

/** Task-progress roll-up: full roster + counts-by-status. */
interface TaskProgress {
  readonly total: number;
  readonly byStatus: Record<string, number>;
  readonly tasks: ReadonlyArray<Record<string, unknown>>;
}

function projectTaskProgress(state: WorkflowStateView): TaskProgress {
  const tasks = Array.isArray(state.tasks) ? state.tasks : [];
  const byStatus: Record<string, number> = {};
  for (const t of tasks) {
    const status = typeof t.status === 'string' ? t.status : 'unknown';
    byStatus[status] = (byStatus[status] ?? 0) + 1;
  }
  return {
    total: tasks.length,
    byStatus,
    tasks: tasks.map((t) => ({
      id: t.id,
      title: t.title,
      status: t.status,
      ...(t.branch !== undefined ? { branch: t.branch } : {}),
      ...(t.worktreePath !== undefined ? { worktreePath: t.worktreePath } : {}),
      ...(t.completedAt !== undefined ? { completedAt: t.completedAt } : {}),
    })),
  };
}

/** Resolve each historical position against the same ordered read of the stream. */
export async function handleViewInspect(
  args: Record<string, unknown>,
  ctx: DispatchContext,
): Promise<ToolResult> {
  const featureId = optionalString(args.featureId);
  if (!featureId) {
    return invalidInput('inspect requires featureId: string', { featureId: 'string' });
  }

  const query = InspectQuerySchema.safeParse(args);
  if (!query.success) return invalidInput(query.error.issues[0]?.message ?? 'Invalid inspect query');

  const { at, diff, firstWhen, capsuleDiff } = query.data;
  const bound = at === undefined ? undefined : parseBound(at);
  if (at !== undefined && bound === undefined) {
    return invalidInput('inspect --at expects a sequence or a UTC timestamp with milliseconds');
  }
  const range = diff === undefined ? undefined : parseDiff(diff);
  if (diff !== undefined && range === undefined) {
    return invalidInput('inspect --diff expects two sequence or timestamp bounds in the form a..b');
  }
  const predicate = firstWhen === undefined ? undefined : parsePredicate(firstWhen);
  if (firstWhen !== undefined && predicate === undefined) {
    return invalidInput('inspect --first-when expects an escaped state path and value in the form path=value');
  }

  const { eventStore } = ctx;
  const limit = optionalPosInt(args.limit) ?? DEFAULT_RECENT_EVENTS;

  try {
    const events = await eventStore.query(featureId);
    if (events.length === 0) {
      return {
        success: true,
        data: {
          featureId,
          workflowExists: false,
          recentEvents: [],
          eventCount: 0,
          ...(predicate === undefined ? {} : { firstWhen: { path: predicate.path, equals: predicate.equals, match: null } }),
        },
        _meta: { workflowExists: false },
      };
    }

    if (capsuleDiff !== undefined) {
      const [fromVersion, toVersion] = capsuleDiff.split('..').map(Number);
      const read = await recordedCapsuleDiff(featureId, events, fromVersion ?? 0, toVersion ?? 0, eventStore.bundleStore);
      if (!read.ok) return { success: false, error: { code: read.refusal.code, message: read.refusal.message } };
      return inspected(featureId, events, limit, foldWorkflowState(events), { capsuleDiff: read.report });
    }

    if (predicate !== undefined) {
      const match = firstProjectionMatch(workflowStateReducer, events, (state) =>
        isDeepStrictEqual(resolveStatePath(state, predicate.segments), predicate.equals),
      );
      const firstWhen = {
        path: predicate.path,
        equals: predicate.equals,
        match: match === undefined ? null : {
          sequence: match.matchedEvent.sequence,
          timestamp: match.matchedEvent.timestamp,
        },
      };
      const searched = match === undefined ? events : events.slice(0, match.eventCount);
      return inspected(featureId, searched, limit, match?.state, { firstWhen });
    }

    const target = range?.to ?? bound;
    const seen = target === undefined ? events : boundEvents(events, target);
    const state = target === undefined
      ? foldWorkflowState(events)
      : await projectAt(workflowStateReducer, eventStore, featureId, target, events);
    if (range !== undefined) {
      const before = await projectAt(workflowStateReducer, eventStore, featureId, range.from, events);
      return inspected(featureId, seen, limit, state, { diff: { ...range, ...diffStates(before, state) } });
    }
    return inspected(featureId, seen, limit, state, bound === undefined ? {} : { at: bound });
  } catch (error) {
    return {
      success: false,
      error: {
        code: 'EVENT_STORE_ERROR',
        message: 'Failed to materialize state from event store: ' +
          (error instanceof Error ? error.message : String(error)),
      },
    };
  }
}

function inspected(
  featureId: string,
  events: readonly WorkflowEvent[],
  limit: number,
  state: WorkflowStateView | undefined,
  history: Record<string, unknown>,
): ToolResult {
  const correlation = latestCorrelationTuple(events);
  const prepared = PreparedVersionSchema.safeParse(events.filter((event) => event.type === 'workflow.prepared').at(-1)?.data);
  const settled = LastSettlementSchema.safeParse(events.filter((event) => event.type === 'execution.settled').at(-1)?.data);
  const attribution = foldAttribution(events);

  return {
    success: true,
    data: {
      featureId,
      workflowExists: true,
      ...(state === undefined ? {} : {
        state: {
          phase: state.phase,
          workflowType: state.workflowType,
          createdAt: state.createdAt,
          updatedAt: state.updatedAt,
        },
        artifacts: state.artifacts,
        taskProgress: projectTaskProgress(state),
      }),
      recentEvents: events.slice(-limit).map(summarizeEvent),
      ...(prepared.success ? { capsuleVersion: prepared.data.capsuleVersion } : {}),
      ...(settled.success ? { lastSettlement: settled.data } : {}),
      ...(correlation !== undefined ? { correlation } : {}),
      ...(attribution.rows.length > 0 ? { attribution: { workflowType: attribution.workflowType, track: attribution.track, rows: attribution.rows } } : {}),
      eventCount: events.length,
      ...history,
    },
    _meta: { workflowExists: true },
  };
}

const EventSummarySchema = z
  .object({
    type: z.string(),
    timestamp: z.string(),
    sequence: z.number(),
    source: z.string().optional(),
  })
  .passthrough();

const CorrelationTupleSchema = z
  .object({
    operationId: z.string().optional(),
    correlationId: z.string().optional(),
    causationId: z.string().optional(),
  })
  .passthrough();

const InspectStateSchema = z
  .object({
    phase: z.string(),
    workflowType: z.string(),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .passthrough();

const TaskProgressSchema = z
  .object({
    total: z.number(),
    byStatus: z.record(z.string(), z.number()),
    tasks: z.array(z.record(z.string(), z.unknown())),
  })
  .passthrough();

const InspectDiffSchema = z.object({
  from: AsOfSchema,
  to: AsOfSchema,
  added: z.record(z.string(), z.unknown()),
  removed: z.record(z.string(), z.unknown()),
  changed: z.record(z.string(), z.object({ from: z.unknown(), to: z.unknown() })),
});

const InspectFirstWhenSchema = z.object({
  path: z.string(),
  equals: z.unknown(),
  match: z.object({ sequence: z.number(), timestamp: z.string() }).nullable(),
});

/** The executor slices of one workflow. The settlement list stays in the export. */
const InspectAttributionSchema = z.object({
  workflowType: z.string(),
  track: z.string().nullable(),
  rows: z.array(z.record(z.string(), z.unknown())),
});

const InspectData = z
  .object({
    featureId: z.string(),
    workflowExists: z.boolean(),
    recentEvents: z.array(EventSummarySchema),
    eventCount: z.number(),
    state: InspectStateSchema.optional(),
    artifacts: z.record(z.string(), z.unknown()).optional(),
    taskProgress: TaskProgressSchema.optional(),
    correlation: CorrelationTupleSchema.optional(),
    capsuleVersion: PreparedVersionSchema.shape.capsuleVersion.optional(),
    lastSettlement: LastSettlementSchema.optional(),
    at: AsOfSchema.optional(),
    diff: InspectDiffSchema.optional(),
    firstWhen: InspectFirstWhenSchema.optional(),
    attribution: InspectAttributionSchema.optional(),
    capsuleDiff: z.object({
      from: z.object({ capsuleVersion: z.number(), capsuleDigest: z.string() }),
      to: z.object({ capsuleVersion: z.number(), capsuleDigest: z.string() }),
      sections: z.record(z.string(), z.array(z.record(z.string(), z.unknown()))),
      flags: z.array(z.record(z.string(), z.unknown())),
    }).optional(),
  })
  .passthrough();

export const InspectOutputSchema = EnvelopeSchema(InspectData);
