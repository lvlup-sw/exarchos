/**
 * `remit find` lists the prepared capsules whose envelope fields match a query.
 * It reads the local ledger and the bundle store, and it appends no event.
 * A hit is a pin: the stream, the capsule version and the capsule digest. Read the body with `capsule`, `inspect` or `verify-receipt`.
 * The match covers envelope fields only. Task instructions, bound knowledge and design-record text are never search input.
 */

import { z } from 'zod';
import type { DispatchContext } from '../../../dispatch/core/dispatch.js';
import type { ToolResult } from '../../../format.js';
import { WorkflowPreparedData, type WorkflowEvent } from '../../../events/schemas.js';
import type { RunBundleStore } from '../../../events/bundle/run-bundle-store.js';
import { capsuleOfRecord } from '../../../workflow/capsule/prepared-custody.js';
import { EnvelopeSchema } from '../../../contract/schemas/envelope.js';

/** The default number of hits. */
const DEFAULT_LIMIT = 20;

/** The envelope of one prepared capsule. Each value is search input. */
export interface CapsuleEnvelope {
  readonly streamId: string;
  readonly workflowType: string;
  readonly capsuleVersion: number;
  readonly capsuleDigest: string;
  readonly definitionVersion: string;
  readonly designVersion: string;
  readonly track: string | null;
  readonly preparedAt: string;
  readonly outcome: string | null;
  readonly goals: readonly string[];
  readonly taskIds: readonly string[];
  readonly taskTitles: readonly string[];
  readonly files: readonly string[];
  readonly invariantIds: readonly string[];
  readonly custody: 'ok' | 'CUSTODY_CORRUPT';
}

/** One hit: the pin, its score and the envelope fields that matched. */
export interface FindHit {
  readonly streamId: string;
  readonly capsuleVersion: number;
  readonly capsuleDigest: string;
  readonly workflowType: string;
  readonly track: string | null;
  readonly preparedAt: string;
  readonly outcome: string | null;
  readonly custody: CapsuleEnvelope['custody'];
  readonly score: number;
  readonly matched: readonly string[];
}

/** Lowercase terms of a query, split on whitespace. */
function termsOf(query: string): string[] {
  return query.toLowerCase().split(/\s+/u).filter((term) => term.length > 0);
}

/** The searchable fields of an envelope, by field name. */
function fieldsOf(envelope: CapsuleEnvelope): ReadonlyArray<readonly [string, readonly string[]]> {
  return [
    ['workflowId', [envelope.streamId]],
    ['workflowType', [envelope.workflowType]],
    ['capsuleDigest', [envelope.capsuleDigest]],
    ['definitionVersion', [envelope.definitionVersion]],
    ['designVersion', [envelope.designVersion]],
    ['track', envelope.track === null ? [] : [envelope.track]],
    ['outcome', envelope.outcome === null ? [] : [envelope.outcome]],
    ['goals', envelope.goals],
    ['taskIds', envelope.taskIds],
    ['taskTitles', envelope.taskTitles],
    ['files', envelope.files],
    ['invariantIds', envelope.invariantIds],
  ];
}

/**
 * Scores one envelope. An exact value match of a term scores 3, and a term inside a value scores 1.
 * Every term must match some field, so an envelope that misses a term scores 0.
 */
export function scoreEnvelope(envelope: CapsuleEnvelope, terms: readonly string[]): { score: number; matched: string[] } {
  let score = 0;
  const matched = new Set<string>();
  for (const term of terms) {
    let termScore = 0;
    for (const [field, values] of fieldsOf(envelope)) {
      for (const value of values) {
        const lower = value.toLowerCase();
        const hit = lower === term ? 3 : lower.includes(term) ? 1 : 0;
        if (hit > 0) matched.add(field);
        termScore += hit;
      }
    }
    if (termScore === 0) return { score: 0, matched: [] };
    score += termScore;
  }
  return { score, matched: [...matched].sort() };
}

/** Reads the envelope of every prepared capsule of one stream. Missing or corrupt custody keeps the row fields. */
export async function envelopesOf(streamId: string, events: readonly WorkflowEvent[], bundles: Pick<RunBundleStore, 'resolve'>): Promise<CapsuleEnvelope[]> {
  const outcomes = new Map<number, string>();
  for (const event of events) {
    if (event.type === 'execution.settled' && typeof event.data?.capsuleVersion === 'number' && typeof event.data.outcome === 'string') {
      outcomes.set(event.data.capsuleVersion, event.data.outcome);
    }
  }
  const envelopes: CapsuleEnvelope[] = [];
  for (const event of events) {
    if (event.type !== 'workflow.prepared') continue;
    const parsed = WorkflowPreparedData.safeParse(event.data);
    if (!parsed.success) continue;
    const record = parsed.data;
    let capsule: Awaited<ReturnType<typeof capsuleOfRecord>>;
    try {
      capsule = await capsuleOfRecord(record, bundles);
    } catch {
      capsule = undefined;
    }
    const tasks = capsule?.capsule.graph.tasks ?? [];
    envelopes.push({
      streamId,
      workflowType: record.workflowType,
      capsuleVersion: record.capsuleVersion,
      capsuleDigest: record.capsuleDigest,
      definitionVersion: record.definitionVersion,
      designVersion: record.designVersion,
      track: record.track ?? null,
      preparedAt: event.timestamp,
      outcome: outcomes.get(record.capsuleVersion) ?? null,
      goals: capsule?.capsule.intent.goals.map((goal) => goal.statement) ?? [],
      taskIds: tasks.map((task) => task.taskId),
      taskTitles: tasks.map((task) => task.title),
      files: [...new Set(tasks.flatMap((task) => task.taskContext?.files ?? []))].sort(),
      invariantIds: [...new Set([
        ...(capsule?.capsule.authority.invariants.flatMap((statement) => (statement.id === undefined ? [] : [statement.id])) ?? []),
        ...(capsule?.capsule.settlementContract.invariantPolicy?.rules.map((rule) => rule.id) ?? []),
      ])].sort(),
      custody: capsule === undefined ? 'CUSTODY_CORRUPT' : 'ok',
    });
  }
  return envelopes;
}

export const FindArgumentsSchema = z.object({
  query: z.string().min(1).max(512).describe('Terms to match against the envelope fields of each capsule'),
  featureId: z.string().min(1).optional().describe('Search this workflow only'),
  all: z.boolean().optional().describe('Search every local workflow'),
  limit: z.number().int().min(1).max(200).optional(),
}).strict();

/** Runs `find`. One of `featureId` and `all` names the scope. */
export async function handleFind(raw: Record<string, unknown>, ctx: DispatchContext): Promise<ToolResult> {
  const parsed = FindArgumentsSchema.safeParse(raw);
  if (!parsed.success) return { success: false, error: { code: 'INVALID_INPUT', message: parsed.error.message } };
  const { query, featureId, all, limit = DEFAULT_LIMIT } = parsed.data;
  if ((featureId === undefined) === (all !== true)) {
    return { success: false, error: { code: 'INVALID_INPUT', message: 'Name one workflow with featureId, or pass all to search every local workflow.' } };
  }
  const terms = termsOf(query);
  const streams = featureId === undefined ? ctx.eventStore.listStreams() : [featureId];
  const hits: FindHit[] = [];
  for (const streamId of streams) {
    const events = await ctx.eventStore.query(streamId);
    for (const envelope of await envelopesOf(streamId, events, ctx.eventStore.bundleStore)) {
      const { score, matched } = scoreEnvelope(envelope, terms);
      if (score === 0) continue;
      hits.push({
        streamId, capsuleVersion: envelope.capsuleVersion, capsuleDigest: envelope.capsuleDigest,
        workflowType: envelope.workflowType, track: envelope.track, preparedAt: envelope.preparedAt,
        outcome: envelope.outcome, custody: envelope.custody, score, matched,
      });
    }
  }
  hits.sort((a, b) => b.score - a.score || (a.streamId < b.streamId ? -1 : a.streamId > b.streamId ? 1 : 0) || a.capsuleVersion - b.capsuleVersion);
  return { success: true, data: { query, scope: featureId ?? 'all', total: hits.length, hits: hits.slice(0, limit) } };
}

const FindHitSchema = z.object({
  streamId: z.string(),
  capsuleVersion: z.number(),
  capsuleDigest: z.string(),
  workflowType: z.string(),
  track: z.string().nullable(),
  preparedAt: z.string(),
  outcome: z.string().nullable(),
  custody: z.enum(['ok', 'CUSTODY_CORRUPT']),
  score: z.number(),
  matched: z.array(z.string()),
}).strict();

/** `find` success: the pins that match, best first. */
export const FindOutputSchema = EnvelopeSchema(z.object({
  query: z.string(),
  scope: z.string(),
  total: z.number(),
  hits: z.array(FindHitSchema),
}).strict());
