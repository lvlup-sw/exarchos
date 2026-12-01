/**
 * The settle stand-in of the design-fidelity benchmark.
 *
 * Settle calls no model. It gives each capsule obligation one verdict from the outcomes
 * of its checks, and then it applies one policy. `tools/formal/Settlement.lean` is the
 * specification.
 *
 * The policy is strict over the approved obligations. A fail holds the task. An unwitnessed
 * obligation blocks the clearance unless a waiver of the capsule lists it. A failed check
 * of an unapproved binding holds nothing and becomes a decision request.
 *
 * Settle is deterministic. The same capsule and the same outcomes give the same bytes.
 */
import { createHash } from 'node:crypto';

import { runChecks } from './checks.js';
import type { CheckContext } from './checks.js';
import { canonicalJson } from './checks/json.js';
import { SCHEMA_VERSION, SettleResultSchema } from './schema.js';
import type { Capsule, Check, CheckOutcome, DecisionRequest, Hold, ObligationVerdict, SettleResult, Verdict } from './schema.js';

/** What `settle` reads: a capsule, the bank row that it judges, and one outcome for each check of the capsule. */
export interface SettleInput {
  readonly capsule: Capsule;
  readonly rowId: string;
  readonly outcomes: readonly CheckOutcome[];
}

/**
 * Returns the verdict of one obligation from the outcomes of its checks. A failed check
 * gives `fail`. No check, or a check that gave `error`, gives `unwitnessed`. Each other
 * case gives `pass`.
 */
export function verdictOf(outcomes: readonly CheckOutcome[]): Verdict {
  if (outcomes.some((outcome) => outcome.status === 'fail')) return 'fail';
  if (outcomes.length === 0 || outcomes.some((outcome) => outcome.status === 'error')) return 'unwitnessed';
  return 'pass';
}

/** Returns the outcome of each check of a capsule, in the order of the checks. A check with no outcome gets `error`. */
function outcomesInOrder(capsule: Capsule, outcomes: readonly CheckOutcome[]): Map<string, CheckOutcome> {
  const known = new Map(capsule.checks.map((check): [string, Check] => [check.id, check]));
  const given = new Map<string, CheckOutcome>();
  for (const outcome of outcomes) {
    const check = known.get(outcome.checkId);
    if (check === undefined) throw new Error(`an outcome names the check ${outcome.checkId}, which the capsule does not hold`);
    if (check.obligationId !== outcome.obligationId) throw new Error(`the outcome of check ${outcome.checkId} names another obligation`);
    if (given.has(outcome.checkId)) throw new Error(`check ${outcome.checkId} has more than one outcome`);
    given.set(outcome.checkId, outcome);
  }
  const ordered = new Map<string, CheckOutcome>();
  for (const check of capsule.checks) {
    ordered.set(
      check.id,
      given.get(check.id) ?? { checkId: check.id, obligationId: check.obligationId, status: 'error', observed: null, message: 'the runner gave no outcome for this check' },
    );
  }
  return ordered;
}

/**
 * Gives one verdict for each obligation of a capsule and applies the policy. The result
 * lists each hold with its contrast and the observed value. It also lists each blocker,
 * each waiver of the capsule, each judgement obligation and each decision request.
 * It refuses a capsule whose pinned digest is not the digest of its approved ledger.
 */
export function settle(input: SettleInput): SettleResult {
  const { capsule } = input;
  if (capsule.digest !== null && capsule.digest !== ledgerDigest(capsule)) {
    throw new Error(`the capsule ${capsule.capsuleId} pins the digest ${capsule.digest}, and its approved ledger has the digest ${ledgerDigest(capsule)}`);
  }
  const outcomes = outcomesInOrder(capsule, input.outcomes);
  const waived = new Set(capsule.waivers.map((waiver) => waiver.obligationId));
  const approved = new Map(capsule.bindings.map((binding): [string, boolean] => [binding.obligationId, binding.approved]));

  const verdicts: ObligationVerdict[] = capsule.obligations.map((obligation) => {
    const own = capsule.checks.filter((check) => check.obligationId === obligation.id).flatMap((check) => outcomes.get(check.id) ?? []);
    return {
      obligationId: obligation.id,
      type: obligation.type,
      verdict: verdictOf(own),
      approved: approved.get(obligation.id) ?? false,
      waived: waived.has(obligation.id),
      outcomes: own,
    };
  });
  const required = verdicts.filter((verdict) => verdict.approved && !verdict.waived && verdict.type !== 'judgement');
  const failedIds = new Set(required.filter((verdict) => verdict.verdict === 'fail').map((verdict) => verdict.obligationId));
  const blockers = required.filter((verdict) => verdict.verdict === 'unwitnessed').map((verdict) => verdict.obligationId);

  const holds: Hold[] = [];
  const decisionRequests: DecisionRequest[] = [];
  for (const outcome of outcomes.values()) {
    if (outcome.status !== 'fail') continue;
    const report = { obligationId: outcome.obligationId, checkId: outcome.checkId, observed: outcome.observed, message: outcome.message };
    if (failedIds.has(outcome.obligationId)) {
      const contrast = capsule.contrasts.find((candidate) => candidate.obligationId === outcome.obligationId);
      if (contrast === undefined) throw new Error(`the approved obligation ${outcome.obligationId} has a failed check and no contrast`);
      holds.push({ ...report, contrast });
    } else if (approved.get(outcome.obligationId) !== true) {
      decisionRequests.push(report);
    }
  }

  return SettleResultSchema.parse({
    schemaVersion: SCHEMA_VERSION,
    capsuleId: capsule.capsuleId,
    itemId: capsule.itemId,
    rowId: input.rowId,
    verdicts,
    decision: failedIds.size === 0 && blockers.length === 0 ? 'cleared' : 'held',
    holds,
    blockers,
    waivers: capsule.waivers,
    humanAudit: verdicts.filter((verdict) => verdict.type === 'judgement').map((verdict) => verdict.obligationId),
    decisionRequests,
    ...(capsule.digest === null ? {} : { meta: { pinnedDigest: capsule.digest, ledgerDigest: ledgerDigest(capsule) } }),
  });
}

/** Runs each check of a capsule on one tree and settles the outcomes. */
export async function settleTree(input: { readonly capsule: Capsule; readonly rowId: string; readonly context: CheckContext }): Promise<SettleResult> {
  const outcomes = await runChecks(input.capsule.checks, input.context);
  return settle({ capsule: input.capsule, rowId: input.rowId, outcomes });
}

/** Returns the canonical bytes of a settle result. Two equal results give the same text. */
export function settleBytes(result: SettleResult): string {
  return canonicalJson(result);
}

/**
 * Returns the digest of the approved ledger of a capsule: each approved obligation with its
 * contrast, its checks and its waiver. A waiver takes the hold authority from an approved
 * obligation, so it is under the digest. A change outside the approved set does not change the digest.
 */
export function ledgerDigest(capsule: Capsule): string {
  const approved = new Set(capsule.bindings.filter((binding) => binding.approved).map((binding) => binding.obligationId));
  const ledger = capsule.obligations
    .filter((obligation) => approved.has(obligation.id))
    .map((obligation) => ({
      obligation,
      contrast: capsule.contrasts.find((contrast) => contrast.obligationId === obligation.id) ?? null,
      checks: capsule.checks.filter((check) => check.obligationId === obligation.id),
      waiver: capsule.waivers.find((waiver) => waiver.obligationId === obligation.id) ?? null,
    }));
  return `sha256:${createHash('sha256').update(canonicalJson(ledger)).digest('hex')}`;
}
