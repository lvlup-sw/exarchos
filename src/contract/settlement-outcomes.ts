/**
 * Every settlement outcome. Each closed enum of the outcome is built from this list.
 *
 * The first three names are the ones that stored rows, bundles and replayed claims carry.
 * `settled` and `deviation-pending` keep their meaning. `rejected` is narrower than in an earlier build.
 * A `rejected` row, bundle or claim of an earlier build can also record a superseded claim.
 * It can also record a failed verification, and the tasks that passed are then recorded complete.
 *
 * `recompile-required` is a batch on a capsule that a later revision replaced.
 * `corrective-capsule` is a batch with a task that is not complete, while the tasks that passed are complete.
 * `accepted-with-rationale` is a complete batch in which a claim records a delegated choice.
 */
export const SETTLEMENT_OUTCOMES = Object.freeze([
  'settled',
  'rejected',
  'deviation-pending',
  'recompile-required',
  'corrective-capsule',
  'accepted-with-rationale',
] as const);

/** How a batch stands after adjudication. */
export type SettlementOutcome = (typeof SETTLEMENT_OUTCOMES)[number];

/**
 * Whether settlement verifies the clean claims of a batch with each outcome. The tasks that passed are then recorded complete.
 * A stale, refused or held batch stops before verification, so nothing in it is verified.
 * The settle verb and the fold of the design units both read this record.
 */
export const SETTLEMENT_OUTCOME_VERIFIES: Readonly<Record<SettlementOutcome, boolean>> = Object.freeze({
  settled: true,
  rejected: false,
  'deviation-pending': false,
  'recompile-required': false,
  'corrective-capsule': true,
  'accepted-with-rationale': true,
});

/** True when `outcome` names an outcome of this build that verifies its batch. Another text does not verify. */
export function settlementOutcomeVerifies(outcome: string): boolean {
  return Object.entries(SETTLEMENT_OUTCOME_VERIFIES).some(([name, verifies]) => name === outcome && verifies);
}
