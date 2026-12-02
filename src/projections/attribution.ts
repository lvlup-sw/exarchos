/**
 * Folds the settlement outcomes of one workflow by the executor that produced them.
 * A row is keyed by the claimed harness, its version and models, the detected harness, the workflow type and the track.
 * The fold reads event rows from sequence one, so it rebuilds from the log alone.
 * The claimed executor is not verified. The detected harness comes from the environment of prepare.
 */

import { z } from 'zod';
import type { WorkflowEvent } from '../events/schemas.js';
import { HarnessIdSchema, SettlementExecutorSchema, type SettlementExecutor } from '../events/schemas.js';

/** The key value for a batch that claims no executor. */
export const UNCLAIMED = 'unclaimed';

/** The key value for a prepare that detected no harness. */
export const UNDETECTED = 'undetected';

/** One settlement as the fold reads it. */
export interface AttributedSettlement {
  readonly sequence: number;
  readonly capsuleVersion: number;
  readonly batchId: string;
  readonly outcome: string;
  readonly executor?: SettlementExecutor;
  readonly detectedHarness?: string;
  readonly decisionRequired: boolean;
  readonly fixCycles: number;
  readonly prepareToSettleMs?: number;
}

/** The counts of one executor slice. */
export interface AttributionRow {
  readonly claimedHarness: string;
  readonly claimedVersion: string | null;
  readonly models: readonly string[];
  readonly detectedHarness: string;
  readonly workflowType: string;
  readonly track: string | null;
  readonly settlements: number;
  readonly outcomes: Readonly<Record<string, number>>;
  readonly correctiveRounds: number;
  readonly decisionRequired: number;
  readonly prepareToSettleMs: { readonly count: number; readonly total: number; readonly max: number };
}

/** The attribution of one workflow: each settlement, then the rows that slice them. */
export interface WorkflowAttribution {
  readonly workflowType: string;
  readonly track: string | null;
  readonly settlements: readonly AttributedSettlement[];
  readonly rows: readonly AttributionRow[];
}

const PreparedFacts = z.object({
  capsuleVersion: z.number().int().positive(),
  workflowType: z.string().min(1),
  track: z.string().min(1).nullable().optional(),
  detectedHarness: HarnessIdSchema.optional(),
}).passthrough();

const SettledFacts = z.object({
  capsuleVersion: z.number().int().positive(),
  batchId: z.string().min(1),
  outcome: z.string().min(1),
  executor: SettlementExecutorSchema.optional(),
  decisionRequired: z.literal(true).optional(),
}).passthrough();

/** The outcome that holds a batch for a deviation decision. It counts as a required decision. */
const HELD_OUTCOME = 'deviation-pending';

/** The outcome of a correction round. */
const CORRECTIVE_OUTCOME = 'corrective-capsule';

/** The pin of one prepared capsule, as the fold keeps it. */
interface PreparedPin {
  readonly timestamp: string;
  readonly workflowType: string;
  readonly track: string | null;
  readonly detectedHarness?: string;
}

/** The running counts of one row while the fold builds it. */
interface RowTally {
  readonly key: Omit<AttributionRow, 'settlements' | 'outcomes' | 'correctiveRounds' | 'decisionRequired' | 'prepareToSettleMs'>;
  settlements: number;
  readonly outcomes: Record<string, number>;
  correctiveRounds: number;
  decisionRequired: number;
  readonly timing: { count: number; total: number; max: number };
}

/** The models of an executor, sorted and without repeats. */
function modelsOf(executor: SettlementExecutor | undefined): string[] {
  return [...new Set((executor?.models ?? []).map((entry) => entry.model))].sort();
}

/** The milliseconds between two ISO timestamps, or undefined when either does not parse. */
function elapsed(from: string | undefined, to: string): number | undefined {
  if (from === undefined) return undefined;
  const ms = Date.parse(to) - Date.parse(from);
  return Number.isFinite(ms) && ms >= 0 ? ms : undefined;
}

/** Orders two strings by code unit. */
function byText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Adds one settlement to the tally of its row. */
function tally(rows: Map<string, RowTally>, settlement: AttributedSettlement, pin: PreparedPin | undefined, workflowType: string, track: string | null): void {
  const key = {
    claimedHarness: settlement.executor?.harness.id ?? UNCLAIMED,
    claimedVersion: settlement.executor?.harness.version ?? null,
    models: modelsOf(settlement.executor),
    detectedHarness: settlement.detectedHarness ?? UNDETECTED,
    workflowType: pin?.workflowType ?? workflowType,
    track: pin === undefined ? track : pin.track,
  };
  const id = JSON.stringify(key);
  const row = rows.get(id) ?? { key, settlements: 0, outcomes: {}, correctiveRounds: 0, decisionRequired: 0, timing: { count: 0, total: 0, max: 0 } };
  row.settlements += 1;
  row.outcomes[settlement.outcome] = (row.outcomes[settlement.outcome] ?? 0) + 1;
  row.correctiveRounds += settlement.fixCycles + (settlement.outcome === CORRECTIVE_OUTCOME ? 1 : 0);
  row.decisionRequired += settlement.decisionRequired ? 1 : 0;
  if (settlement.prepareToSettleMs !== undefined) {
    row.timing.count += 1;
    row.timing.total += settlement.prepareToSettleMs;
    row.timing.max = Math.max(row.timing.max, settlement.prepareToSettleMs);
  }
  rows.set(id, row);
}

/**
 * Folds the event rows of one workflow in sequence order.
 * A `workflow.fix-cycle` row counts against the settlement that follows it, because settle writes both in one commit.
 * A held batch and a settlement that stayed for a decision both count as a required decision.
 */
export function foldAttribution(events: readonly WorkflowEvent[]): WorkflowAttribution {
  const ordered = [...events].sort((a, b) => a.sequence - b.sequence);
  const prepared = new Map<number, PreparedPin>();
  let workflowType = '';
  let track: string | null = null;
  let pendingFixCycles = 0;
  const settlements: AttributedSettlement[] = [];

  for (const event of ordered) {
    if (event.type === 'workflow.started' && typeof event.data?.workflowType === 'string' && workflowType === '') {
      workflowType = event.data.workflowType;
    } else if (event.type === 'workflow.prepared') {
      const facts = PreparedFacts.safeParse(event.data);
      if (!facts.success) continue;
      workflowType = facts.data.workflowType;
      track = facts.data.track ?? null;
      prepared.set(facts.data.capsuleVersion, {
        timestamp: event.timestamp,
        workflowType: facts.data.workflowType,
        track,
        ...(facts.data.detectedHarness === undefined ? {} : { detectedHarness: facts.data.detectedHarness }),
      });
    } else if (event.type === 'workflow.fix-cycle') {
      pendingFixCycles += 1;
    } else if (event.type === 'execution.settled') {
      const facts = SettledFacts.safeParse(event.data);
      if (!facts.success) continue;
      const pin = prepared.get(facts.data.capsuleVersion);
      const ms = elapsed(pin?.timestamp, event.timestamp);
      settlements.push({
        sequence: event.sequence,
        capsuleVersion: facts.data.capsuleVersion,
        batchId: facts.data.batchId,
        outcome: facts.data.outcome,
        ...(facts.data.executor === undefined ? {} : { executor: facts.data.executor }),
        ...(pin?.detectedHarness === undefined ? {} : { detectedHarness: pin.detectedHarness }),
        decisionRequired: facts.data.decisionRequired === true || facts.data.outcome === HELD_OUTCOME,
        fixCycles: pendingFixCycles,
        ...(ms === undefined ? {} : { prepareToSettleMs: ms }),
      });
      pendingFixCycles = 0;
    }
  }

  const rows = new Map<string, RowTally>();
  for (const settlement of settlements) tally(rows, settlement, prepared.get(settlement.capsuleVersion), workflowType, track);

  return {
    workflowType,
    track,
    settlements,
    rows: [...rows.entries()].sort(([a], [b]) => byText(a, b)).map(([, row]) => ({
      ...row.key,
      settlements: row.settlements,
      outcomes: Object.fromEntries(Object.entries(row.outcomes).sort(([a], [b]) => byText(a, b))),
      correctiveRounds: row.correctiveRounds,
      decisionRequired: row.decisionRequired,
      prepareToSettleMs: { ...row.timing },
    })),
  };
}
