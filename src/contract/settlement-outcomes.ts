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

