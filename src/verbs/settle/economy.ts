/**
 * The response budget of `settle`, and the summary that replaces a receipt over that budget.
 * The structural half of a receipt is small and fixed, but `findings` grows with the number of defects in the batch.
 * A settled batch of a dozen tasks with no findings is about 900 bytes, or about 225 estimated tokens.
 * Each finding adds about 150 bytes.
 * The budget is more than twice the settled shape, so a few findings show in full before the reducer pages.
 *
 * The dispatcher does not measure a summary. Thus the summary measures itself with the estimator
 * of the dispatcher, and it trims itself until it is within the budget.
 */

import { estimateOutputTokens, SUMMARY_FIRST_PAGE_ITEMS } from '../../dispatch/core/economy.js';
import { SettlementDetailInvocationSchema, type SettlementDetailInvocation } from './schemas.js';
import type { SettlementReceipt } from './types.js';

export const SETTLE_ECONOMY_BUDGET_TOKENS = 1000;

/**
 * Describes the reads for the details omitted from a settle summary.
 */
export const SETTLE_DETAIL_READ =
  'The settlement bundle that bundleRefs names holds each finding and outcome. exarchos export ' +
  '(exarchos_view export) returns the stored record of the batch. These reads do not recover omitted phase-move targets.';

/** The most verification outcomes that a summary lists. */
const SUMMARY_VERIFICATION_OUTCOMES = 4;

/** One finding on the first page, without its message. */
interface SummaryFinding {
  readonly kind: unknown;
  readonly subject: unknown;
  readonly at: unknown;
}

/**
 * One verification outcome in a summary. A failure also names its operation and the leaf that halted it.
 * The `orchestrate.intent_executed` row of that operation id holds the receipt of the halted segment, and `exarchos export` reads it.
 */
interface SummaryVerificationOutcome {
  readonly taskId: unknown;
  readonly outcome: unknown;
  readonly operationId?: unknown;
  readonly failedLeaf?: unknown;
}

/** One unresolved task in a summary: the task, and the kind of the finding against it. */
interface SummaryUnresolvedTask {
  readonly taskId: unknown;
  readonly cause: unknown;
}

/**
 * The part of a summary that no trim removes. A decision round answers each pending deviation by
 * its id, so a held batch is decided from this part alone.
 */
interface SettlementSummaryCore {
  /** Which settlement round of the batch this is. */
  readonly round: unknown;
  /** Each deviation that a held batch waits on, as its id and its kind. */
  readonly pendingDeviations?: ReadonlyArray<{
    readonly deviationId: unknown;
    readonly deviationKind: unknown;
  }>;
  /** Each decision that the round recorded, as the deviation id and the decision. */
  readonly decisions?: ReadonlyArray<{
    readonly deviationId: unknown;
    readonly decision: unknown;
  }>;
  /** The design revision that the round recorded, as its two versions and its deviation ids. */
  readonly designRevision?: {
    readonly priorDesignVersion: unknown;
    readonly nextDesignVersion: unknown;
    readonly deviationIds: unknown;
  };
  /** What the commit did to the phase, without the list of edge verdicts. The caller decides the next call from it. */
  readonly phaseMove?: Readonly<Record<string, unknown>> & {
    readonly admittedTargets?: readonly string[];
    readonly admittedTargetsOmitted?: number;
  };
}

/**
 * The shape of the capped receipt. It is declared, not inferred, so each field that a caller needs is a compile-time obligation of the reducer.
 */
export interface SettlementReceiptSummary extends SettlementSummaryCore {
  readonly summary: string;
  /**
   * `shown` counts the findings on the first page. `verification` counts the outcomes of the
   * receipt, and `verificationOmitted` counts the outcomes that the summary does not list.
   *
   * `unresolved` counts the unresolved tasks of the receipt, and no trim removes it.
   * `unresolvedOmitted` counts the tasks that the summary does not list. The two counts are
   * present only when the receipt names its unresolved tasks.
   */
  readonly counts: {
    readonly findings: number;
    readonly shown: number;
    readonly acceptedTasks: number;
    readonly verification: number;
    readonly verificationOmitted: number;
    readonly unresolved?: number;
    readonly unresolvedOmitted?: number;
  };
  /** The first page of findings. A trim empties it, and it stays an array as the capped shape requires. */
  readonly firstPage: ReadonlyArray<SummaryFinding>;
  readonly operationId: unknown;
  readonly outcome: unknown;
  readonly capsule: unknown;
  readonly adjudicated: unknown;
  readonly tailSequence: unknown;
  /**
   * At most four verification outcomes, with the failures first. A trim empties the list.
   * A caller that corrects a batch needs the operation id of a halted segment to read its receipt.
   */
  readonly verification: ReadonlyArray<SummaryVerificationOutcome>;
  /**
   * The unresolved tasks of the receipt, from the first, as many as the budget holds. The list is
   * present only when the receipt names its unresolved tasks. The `execution.settled` row holds each one.
   */
  readonly unresolved?: ReadonlyArray<SummaryUnresolvedTask>;
  /** The settlement bundle identifies the full findings. */
  readonly bundleRefs: unknown;
  readonly detailRead?: SettlementDetailInvocation;
}

/**
 * The receipt fields that the summary reads. Each field is optional, because a receipt replayed
 * from the claim of an earlier build carries fewer fields.
 */
interface CappableReceipt {
  readonly operationId?: unknown;
  readonly outcome?: unknown;
  readonly streamId?: unknown;
  readonly capsule?: { readonly batchId?: unknown; readonly capsuleVersion?: unknown; readonly workflowId?: unknown };
  readonly adjudicated?: unknown;
  readonly tailSequence?: unknown;
  readonly bundleRefs?: unknown;
  readonly round?: unknown;
  readonly acceptedTasks?: ReadonlyArray<unknown>;
  readonly unresolved?: ReadonlyArray<{ readonly taskId?: unknown; readonly cause?: unknown }>;
  readonly findings?: ReadonlyArray<{
    readonly kind?: unknown;
    readonly subject?: unknown;
    readonly at?: unknown;
  }>;
  readonly verification?: ReadonlyArray<{
    readonly taskId?: unknown;
    readonly outcome?: unknown;
    readonly operationId?: unknown;
    readonly failedLeaf?: unknown;
  }>;
  readonly pendingDeviations?: ReadonlyArray<{
    readonly deviationId?: unknown;
    readonly deviationKind?: unknown;
  }>;
  readonly decisions?: ReadonlyArray<{
    readonly deviationId?: unknown;
    readonly decision?: unknown;
  }>;
  readonly designRevision?: {
    readonly priorDesignVersion?: unknown;
    readonly nextDesignVersion?: unknown;
    readonly deviationIds?: unknown;
  };
  readonly phaseMove?: unknown;
}

/** The phase move of a receipt without its list of edge verdicts, or undefined when the receipt holds no move. */
function phaseMoveWithoutEdges(phaseMove: unknown): Readonly<Record<string, unknown>> | undefined {
  if (typeof phaseMove !== 'object' || phaseMove === null || Array.isArray(phaseMove)) return undefined;
  return Object.fromEntries(Object.entries(phaseMove).filter(([key]) => key !== 'edges'));
}

/** Complete admitted target names, once each in edge order. These names exist only in capped output. */
function admittedTargetsOf(phaseMove: unknown): readonly string[] {
  if (typeof phaseMove !== 'object' || phaseMove === null || !('kind' in phaseMove) || phaseMove.kind !== 'stayed') return [];
  if (!('edges' in phaseMove) || !Array.isArray(phaseMove.edges)) return [];
  const targets = new Set<string>();
  const edges: readonly unknown[] = phaseMove.edges;
  for (const edge of edges) {
    if (typeof edge !== 'object' || edge === null) continue;
    if ('verdict' in edge && edge.verdict === 'allow' && 'to' in edge && typeof edge.to === 'string') targets.add(edge.to);
  }
  return [...targets];
}

/** The list, or undefined for a value that is not an array. */
function listOrUndefined<T>(value: ReadonlyArray<T> | undefined): ReadonlyArray<T> | undefined {
  return Array.isArray(value) ? value : undefined;
}

/**
 * The core of a summary. A deviation keeps its id and its kind, and a decision keeps its id and
 * its decision. The statement, the affected tasks, the actor and the rationale stay in the
 * settlement bundle. A phase move keeps each field except its edge verdicts. A field that the receipt does not carry is absent.
 */
function summaryCoreOf(receipt: CappableReceipt): SettlementSummaryCore {
  const pending = listOrUndefined(receipt.pendingDeviations);
  const decisions = listOrUndefined(receipt.decisions);
  const revision = receipt.designRevision;
  const phaseMove = phaseMoveWithoutEdges(receipt.phaseMove);
  return {
    round: receipt.round,
    ...(pending !== undefined
      ? {
          pendingDeviations: pending.map((deviation) => ({
            deviationId: deviation.deviationId,
            deviationKind: deviation.deviationKind,
          })),
        }
      : {}),
    ...(decisions !== undefined
      ? {
          decisions: decisions.map((decision) => ({
            deviationId: decision.deviationId,
            decision: decision.decision,
          })),
        }
      : {}),
    ...(revision !== undefined
      ? {
          designRevision: {
            priorDesignVersion: revision.priorDesignVersion,
            nextDesignVersion: revision.nextDesignVersion,
            deviationIds: revision.deviationIds,
          },
        }
      : {}),
    ...(phaseMove !== undefined ? { phaseMove } : {}),
  };
}

/**
 * The largest count below `limit` for which `fits` holds, or zero when it holds for none.
 * `fits` must hold for each count below a count for which it holds.
 */
function largestFittingCount(limit: number, fits: (count: number) => boolean): number {
  let fitting = 0;
  let tooMany = limit;
  while (tooMany - fitting > 1) {
    const middle = Math.floor((fitting + tooMany) / 2);
    if (fits(middle)) fitting = middle;
    else tooMany = middle;
  }
  return fitting;
}

/**
 * Reduce a receipt to a summary that is within the budget.
 *
 * The summary holds a core, the first page of findings, and at most four verification outcomes.
 * For a receipt that names its unresolved tasks, it also holds their count and their entries.
 * A summary over the budget first loses its findings page, and then its verification outcomes.
 * It then loses unresolved entries from the end, and it says how many it omits.
 *
 * Complete admitted targets survive until diagnostics are empty. The largest fitting prefix states its omitted count.
 * If the target fields cannot fit, a bounded summary marker replaces them. No trim removes the core or the count.
 *
 * `adjudicated` stays whole, because the census tells zero findings apart from the first page of many.
 * The fields after `firstPage` pass through `CappedDataSchema`, which is `.passthrough()`.
 */
export function summarizeSettlementReceipt(data: unknown): SettlementReceiptSummary {
  const receipt = data as CappableReceipt;
  const findings = listOrUndefined(receipt.findings) ?? [];
  const accepted = listOrUndefined(receipt.acceptedTasks) ?? [];
  const traces = listOrUndefined(receipt.verification) ?? [];
  const named = listOrUndefined(receipt.unresolved);
  const unresolved: ReadonlyArray<SummaryUnresolvedTask> = (named ?? []).map((task) => ({
    taskId: task.taskId,
    cause: task.cause,
  }));
  const core = summaryCoreOf(receipt);
  const targets = admittedTargetsOf(receipt.phaseMove);
  const invocation = SettlementDetailInvocationSchema.safeParse({
    tool: 'exarchos_view',
    action: 'export',
    arguments: { featureId: receipt.streamId ?? receipt.capsule?.workflowId },
  });
  let detailRead = invocation.success ? invocation.data : undefined;

  const firstPage: ReadonlyArray<SummaryFinding> = findings
    .slice(0, SUMMARY_FIRST_PAGE_ITEMS)
    .map((finding) => ({ kind: finding.kind, subject: finding.subject, at: finding.at }));
  const failuresFirst = [
    ...traces.filter((trace) => trace.outcome === 'failed'),
    ...traces.filter((trace) => trace.outcome !== 'failed'),
  ];
  const outcomes: ReadonlyArray<SummaryVerificationOutcome> = failuresFirst
    .slice(0, SUMMARY_VERIFICATION_OUTCOMES)
    .map((trace) =>
      trace.outcome === 'failed'
        ? {
            taskId: trace.taskId,
            outcome: trace.outcome,
            operationId: trace.operationId,
            failedLeaf: trace.failedLeaf,
          }
        : { taskId: trace.taskId, outcome: trace.outcome },
    );

  const assemble = (
    page: ReadonlyArray<SummaryFinding>,
    shown: ReadonlyArray<SummaryVerificationOutcome>,
    listed: number,
    targetCount = targets.length,
  ): SettlementReceiptSummary => ({
    summary:
      `batch '${String(receipt.capsule?.batchId)}' of capsule v${String(receipt.capsule?.capsuleVersion)} ` +
      `${String(receipt.outcome)} — ${accepted.length} task(s) accepted, ` +
      (named !== undefined ? `${unresolved.length} task(s) unresolved, ` : '') +
      `${findings.length} finding(s)` +
      (findings.length > page.length ? `; ${page.length} shown` : '') +
      (traces.length > shown.length
        ? `; ${shown.length} of ${traces.length} verification outcome(s) shown`
        : '') +
      (unresolved.length > listed ? `; ${listed} of ${unresolved.length} unresolved task(s) shown` : ''),
    counts: {
      findings: findings.length,
      shown: page.length,
      acceptedTasks: accepted.length,
      verification: traces.length,
      verificationOmitted: traces.length - shown.length,
      ...(named !== undefined
        ? { unresolved: unresolved.length, unresolvedOmitted: unresolved.length - listed }
        : {}),
    },
    firstPage: page,
    operationId: receipt.operationId,
    outcome: receipt.outcome,
    capsule: receipt.capsule,
    adjudicated: receipt.adjudicated,
    tailSequence: receipt.tailSequence,
    verification: shown,
    ...(named !== undefined ? { unresolved: unresolved.slice(0, listed) } : {}),
    bundleRefs: receipt.bundleRefs,
    ...(detailRead === undefined ? {} : { detailRead }),
    ...core,
    ...(targets.length > 0 ? {
      phaseMove: {
        ...core.phaseMove,
        admittedTargets: targets.slice(0, targetCount),
        admittedTargetsOmitted: targets.length - targetCount,
      },
    } : {}),
  });
  const fits = (candidate: SettlementReceiptSummary): boolean =>
    estimateOutputTokens(candidate) <= SETTLE_ECONOMY_BUDGET_TOKENS;

  /** Trims diagnostics to fit the current summary fields. */
  const fitSummary = (): SettlementReceiptSummary => {
    const every = unresolved.length;
    const whole = assemble(firstPage, outcomes, every);
    if (fits(whole)) return whole;
    const withoutFindingsPage = assemble([], outcomes, every);
    if (fits(withoutFindingsPage)) return withoutFindingsPage;
    const withoutOutcomes = assemble([], [], every);
    if (fits(withoutOutcomes)) return withoutOutcomes;
    const listed = largestFittingCount(every, (count) => fits(assemble([], [], count)));
    const trimmed = assemble([], [], listed);
    if (fits(trimmed) || targets.length === 0) return trimmed;
    const emptyTargets = assemble([], [], 0, 0);
    if (fits(emptyTargets)) {
      const count = largestFittingCount(targets.length, (count) => fits(assemble([], [], 0, count)));
      return assemble([], [], 0, count);
    }
    if (core.phaseMove === undefined) return trimmed;
    const fallback = { ...emptyTargets, phaseMove: core.phaseMove, summary: 'Admitted target detail omitted.' };
    return fallback;
  };

  const summary = fitSummary();
  if (detailRead === undefined || fits(summary)) return summary;

  detailRead = undefined;
  return fitSummary();
}

/**
 * The receipt as a refusal carries it on its error. An error is never capped, so a receipt over
 * the budget goes as its summary, and a receipt within the budget goes whole.
 */
export function settlementReceiptWithinBudget(
  receipt: SettlementReceipt,
): SettlementReceipt | SettlementReceiptSummary {
  return estimateOutputTokens(receipt) <= SETTLE_ECONOMY_BUDGET_TOKENS ? receipt : summarizeSettlementReceipt(receipt);
}
