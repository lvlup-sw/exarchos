/**
 * Generated seed: the `outputSchema` vacuity allowlist. Each id names an action whose success `data` schema is `z.unknown()`.
 * The list came from `censusOutputSchemas().vacuous`, and the census tests derive it again on each run.
 * It is a membership list, not a count. A count does not change when one vacuous action replaces another.
 *
 * {@link VacuityWaiverId} is the union of the keys, and `vacuityWaiver()` accepts no other id. Thus a new action cannot declare a vacuous schema.
 *
 * `auditVacuityAllowlist()` fails on an unwaived vacuous action, and on a waiver whose action is no longer vacuous.
 * `auditVacuitySeedIntegrity()` pins the key union of the two maps to a frozen digest, so a swap of one key for another fails.
 * `auditVacuityExpiry()` fails on a past `expires` date, or on a date later than the cap of the owner.
 * `deriveOwnerCohorts()` derives the cap of each owner from the seed, so the dates differ by owner. Only the CI guard reads the clock.
 *
 * To shrink the list, give the action a real `data` schema with `withCappedShape(...)`. Then move its line to {@link VACUITY_RETIRED}, with `retiredAt` in place of `expires`.
 * A deleted action retires its waiver the same way. Never add an entry to either map.
 */

/** One waiver: who owns paying it down, and by when. */
export interface VacuityWaiverEntry {
  /** Team accountable for replacing the vacuous schema with a real one. */
  readonly owner: string;
  /**
   * The last day (YYYY-MM-DD) on which the waiver is live. `auditVacuityExpiry()` fails when this day is past.
   * It also fails on a date later than the owner cohort slot or `VACUITY_EXPIRY_HORIZON`, so an entry cannot get more time. An earlier date is always legal.
   */
  readonly expires: string;
}

/**
 * One paid-down or deleted seed entry.
 * The 2026-12-01 verb cut renamed the keys and recomputed the pinned digest.
 * After that cut, a paydown does not change the digest.
 * It is not a suppression list. `auditVacuityAllowlist` reports a retired id that is still vacuous as `UNWAIVED_VACUITY`.
 */
export interface VacuityRetiredEntry {
  /** Team that owned the paydown. Carried over from the waiver. */
  readonly owner: string;
  /** ISO date (YYYY-MM-DD) on which the entry left {@link VACUITY_ALLOWLIST}. */
  readonly retiredAt: string;
}

export const VACUITY_ALLOWLIST = Object.freeze({
  'remit.doctor': { owner: 'orchestration', expires: '2027-02-28' },
  'remit.onboard': { owner: 'orchestration', expires: '2027-02-28' },
}) satisfies Readonly<Record<string, VacuityWaiverEntry>>;

/**
 * Seed entries that left {@link VACUITY_ALLOWLIST}, because the action got a real schema or the action is gone.
 * The 2026-12-01 verb cut renamed these keys to plain verbs and recomputed the pinned digest.
 * After that cut, a paydown moves a key from the live map into this map and the digest stays the same.
 * A later add, drop, or swap of a key fails the pin.
 */
export const VACUITY_RETIRED: Readonly<Record<string, VacuityRetiredEntry>> = Object.freeze({
  /**
   * The schema of `describe` is `EventDescribeOutputSchema` in `contract/schemas/describe.ts`.
   * The `append`, `batch_append` and `query` actions are retired. The retired-action table refuses a call of each before dispatch.
   */
  'append': {
    owner: 'event-store',
    retiredAt: '2026-10-23',
  },
  'batch_append': {
    owner: 'event-store',
    retiredAt: '2026-10-23',
  },
  'describe': {
    owner: 'event-store',
    retiredAt: '2026-10-23',
  },
  'query': {
    owner: 'event-store',
    retiredAt: '2026-10-23',
  },
  /** The provider writer is deleted. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'add_pr_comment': {
    owner: 'orchestration',
    retiredAt: '2026-11-23',
  },
  /** The provider read is deleted. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'assess_stack': {
    owner: 'orchestration',
    retiredAt: '2026-11-23',
  },
  /** The provider read is deleted. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'check_ci': {
    owner: 'orchestration',
    retiredAt: '2026-11-23',
  },
  /** The provider read is deleted. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'check_coderabbit': {
    owner: 'orchestration',
    retiredAt: '2026-11-23',
  },
  /** The action now declares `withCappedShape(CheckInvariantConformanceOutputSchema)`. */
  'check_invariant_conformance': {
    owner: 'orchestration',
    retiredAt: '2026-08-07',
  },
  /** The provider read is deleted. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'check_pr_comments': {
    owner: 'orchestration',
    retiredAt: '2026-11-23',
  },
  /** The provider writer is deleted. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'create_issue': {
    owner: 'orchestration',
    retiredAt: '2026-11-23',
  },
  /** The provider writer is deleted. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'create_pr': {
    owner: 'orchestration',
    retiredAt: '2026-11-23',
  },
  /**
   * `cutover_decide` and `cutover_readiness` were new actions with a waiver, which the allowlist forbids. It records only inherited debt.
   * Both now declare `withCappedShape(...)` over the contracts in `verbs/gates/cutover-readiness-schema.ts`.
   */
  'cutover_decide': {
    owner: 'orchestration',
    retiredAt: '2026-08-10',
  },
  'cutover_readiness': {
    owner: 'orchestration',
    retiredAt: '2026-08-10',
  },
  /** The provider read is deleted. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'get_pr_comments': {
    owner: 'orchestration',
    retiredAt: '2026-11-23',
  },
  /** The provider read is deleted. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'list_prs': {
    owner: 'orchestration',
    retiredAt: '2026-11-23',
  },
  /** The local merge action is deleted. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'merge_orchestrate': {
    owner: 'orchestration',
    retiredAt: '2026-11-23',
  },
  /** The provider writer is deleted. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'merge_pr': {
    owner: 'orchestration',
    retiredAt: '2026-11-23',
  },
  /** The action is deleted. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'check_test_adequacy': {
    owner: 'orchestration',
    retiredAt: '2026-11-25',
  },
  /** The action is deleted. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'mutation-adequacy': {
    owner: 'orchestration',
    retiredAt: '2026-11-23',
  },
  /** The worktree provisioning action is deleted. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'setup_worktree': {
    owner: 'orchestration',
    retiredAt: '2026-11-23',
  },
  /** The provider read is deleted. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'validate_pr_stack': {
    owner: 'orchestration',
    retiredAt: '2026-11-23',
  },
  /** The sync tool is deleted. The retired-action table refuses a call of `now` before dispatch, so it declares no schema. */
  'remit_sync.now': {
    owner: 'workflow-platform',
    retiredAt: '2026-10-24',
  },
  /**
   * The action is now `stack_place`, and it declares `withCappedShape(StackPlaceOutputSchema)`.
   * A waiver under the new key is a key swap, which the digest rejects. The row keeps the `views` owner, because the debt was theirs.
   */
  'stack_place': {
    owner: 'views',
    retiredAt: '2026-08-17',
  },
  /**
   * The cancel, checkpoint and cleanup actions are retired. The retired-action table refuses a call of each before dispatch.
   * The schema of `describe` is `WorkflowDescribeOutputSchema` in `contract/schemas/describe.ts`.
   */
  'cancel': {
    owner: 'workflow-platform',
    retiredAt: '2026-10-24',
  },
  'checkpoint': {
    owner: 'workflow-platform',
    retiredAt: '2026-10-24',
  },
  'cleanup': {
    owner: 'workflow-platform',
    retiredAt: '2026-10-24',
  },
  'feedback': {
    owner: 'workflow-platform',
    retiredAt: '2026-10-24',
  },
  /** The workflow get action is retired. The retired-action table refuses a call of it before dispatch. */
  'get': {
    owner: 'workflow-platform',
    retiredAt: '2026-10-24',
  },
  /** These five workflow actions are retired. The retired-action table refuses a call of each before dispatch. */
  'init': {
    owner: 'workflow-platform',
    retiredAt: '2026-10-24',
  },
  'reconcile': {
    owner: 'workflow-platform',
    retiredAt: '2026-10-24',
  },
  'rehydrate': {
    owner: 'workflow-platform',
    retiredAt: '2026-10-24',
  },
  'transition': {
    owner: 'workflow-platform',
    retiredAt: '2026-10-24',
  },
  'update': {
    owner: 'workflow-platform',
    retiredAt: '2026-10-24',
  },
  /** The check is an internal step of settle and leaves the registry. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'check_static_analysis': {
    owner: 'orchestration',
    retiredAt: '2026-11-27',
  },
  /** The check is an internal step of settle and leaves the registry. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'check_integration_suite': {
    owner: 'orchestration',
    retiredAt: '2026-11-27',
  },
  /** The check is an internal step of settle and leaves the registry. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'check_security_scan': {
    owner: 'orchestration',
    retiredAt: '2026-11-27',
  },
  /** The action is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'check_context_economy': {
    owner: 'orchestration',
    retiredAt: '2026-11-27',
  },
  /** The action is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'check_operational_resilience': {
    owner: 'orchestration',
    retiredAt: '2026-11-27',
  },
  /** The action is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'check_workflow_determinism': {
    owner: 'orchestration',
    retiredAt: '2026-11-27',
  },
  /** The check is an internal step of settle and leaves the registry. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'check_review_verdict': {
    owner: 'orchestration',
    retiredAt: '2026-11-27',
  },
  /** The action is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'check_convergence': {
    owner: 'orchestration',
    retiredAt: '2026-11-27',
  },
  /** The action is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'check_provenance_chain': {
    owner: 'orchestration',
    retiredAt: '2026-11-27',
  },
  /** The action is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'check_design_completeness': {
    owner: 'orchestration',
    retiredAt: '2026-11-27',
  },
  /** The action is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'check_plan_coverage': {
    owner: 'orchestration',
    retiredAt: '2026-11-27',
  },
  /** The action is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'check_exploration_depth': {
    owner: 'orchestration',
    retiredAt: '2026-11-27',
  },
  /** The check is an internal step of settle and leaves the registry. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'check_contract_drift': {
    owner: 'orchestration',
    retiredAt: '2026-11-27',
  },
  /** The check is an internal step of settle and leaves the registry. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'check_mock_boundary': {
    owner: 'orchestration',
    retiredAt: '2026-11-27',
  },
  /** The action is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'check_post_merge': {
    owner: 'orchestration',
    retiredAt: '2026-11-27',
  },
  /** The action is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'check_task_decomposition': {
    owner: 'orchestration',
    retiredAt: '2026-11-27',
  },
  /** The action is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'check_event_emissions': {
    owner: 'orchestration',
    retiredAt: '2026-11-27',
  },
  /** The action is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'review_diff': {
    owner: 'orchestration',
    retiredAt: '2026-11-27',
  },
  /** The action is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'verify_worktree': {
    owner: 'orchestration',
    retiredAt: '2026-11-27',
  },
  /** The action is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'check_coverage_thresholds': {
    owner: 'orchestration',
    retiredAt: '2026-11-27',
  },
  /** The action is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'validate_pr_body': {
    owner: 'orchestration',
    retiredAt: '2026-11-27',
  },
  /** The action is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'debug_review_gate': {
    owner: 'orchestration',
    retiredAt: '2026-11-27',
  },
  /** The action is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'classify_review_items': {
    owner: 'orchestration',
    retiredAt: '2026-11-27',
  },
  /** The action is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'generate_traceability': {
    owner: 'orchestration',
    retiredAt: '2026-11-27',
  },
  /** The action is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'spec_coverage_check': {
    owner: 'orchestration',
    retiredAt: '2026-11-27',
  },
  /** The action is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'verify_worktree_baseline': {
    owner: 'orchestration',
    retiredAt: '2026-11-27',
  },
  /** The action is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'verify_delegation_saga': {
    owner: 'orchestration',
    retiredAt: '2026-11-27',
  },
  /** The action is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'post_delegation_check': {
    owner: 'orchestration',
    retiredAt: '2026-11-27',
  },
  /** The action is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'pre_synthesis_check': {
    owner: 'orchestration',
    retiredAt: '2026-11-27',
  },
  /** The action is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'check_polish_scope': {
    owner: 'orchestration',
    retiredAt: '2026-11-27',
  },
  /** The action is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'needs_schema_sync': {
    owner: 'orchestration',
    retiredAt: '2026-11-27',
  },
  /** The action is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'verify_doc_links': {
    owner: 'orchestration',
    retiredAt: '2026-11-27',
  },
  /** The action is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'verify_review_triage': {
    owner: 'orchestration',
    retiredAt: '2026-11-27',
  },
  /** The check is an internal step of settle and leaves the registry. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'task_complete': {
    owner: 'orchestration',
    retiredAt: '2026-11-27',
  },
  /** The action is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'agent_spec': {
    owner: 'orchestration',
    retiredAt: '2026-11-28',
  },
  /** The action is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'assess_refactor_scope': {
    owner: 'orchestration',
    retiredAt: '2026-11-28',
  },
  /** The action is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'discover_bridge': {
    owner: 'orchestration',
    retiredAt: '2026-11-28',
  },
  /** The action is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'extract_fix_tasks': {
    owner: 'orchestration',
    retiredAt: '2026-11-28',
  },
  /** The action is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'extract_task': {
    owner: 'orchestration',
    retiredAt: '2026-11-28',
  },
  /** The action is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'finalize_oneshot': {
    owner: 'orchestration',
    retiredAt: '2026-11-28',
  },
  /** The action is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'invariants_add': {
    owner: 'orchestration',
    retiredAt: '2026-11-28',
  },
  /** The action is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'invariants_scaffold': {
    owner: 'orchestration',
    retiredAt: '2026-11-28',
  },
  /** The action is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'investigation_timer': {
    owner: 'orchestration',
    retiredAt: '2026-11-28',
  },
  /** The action is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'prepare_delegation': {
    owner: 'orchestration',
    retiredAt: '2026-11-28',
  },
  /** The action is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'prepare_review': {
    owner: 'orchestration',
    retiredAt: '2026-11-28',
  },
  /** The action is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'prepare_synthesis': {
    owner: 'orchestration',
    retiredAt: '2026-11-28',
  },
  /** The action is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'prune_stale_workflows': {
    owner: 'orchestration',
    retiredAt: '2026-11-28',
  },
  /** The action is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'reconcile_state': {
    owner: 'orchestration',
    retiredAt: '2026-11-28',
  },
  /** The action is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'request_synthesize': {
    owner: 'orchestration',
    retiredAt: '2026-11-28',
  },
  /** The action is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'review_triage': {
    owner: 'orchestration',
    retiredAt: '2026-11-28',
  },
  /** The action is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'runbook': {
    owner: 'orchestration',
    retiredAt: '2026-11-28',
  },
  /** The action is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'select_debug_track': {
    owner: 'orchestration',
    retiredAt: '2026-11-28',
  },
  /** The action is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'task_claim': {
    owner: 'orchestration',
    retiredAt: '2026-11-28',
  },
  /** The action is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'task_fail': {
    owner: 'orchestration',
    retiredAt: '2026-11-28',
  },
  /** The analytic view is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'code_quality': {
    owner: 'views',
    retiredAt: '2026-11-28',
  },
  /** The analytic view is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'convergence': {
    owner: 'views',
    retiredAt: '2026-11-28',
  },
  /** The analytic view is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'eval_results': {
    owner: 'views',
    retiredAt: '2026-11-28',
  },
  /** The analytic view is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'gate_reliability': {
    owner: 'views',
    retiredAt: '2026-11-28',
  },
  /** The analytic view is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'provenance': {
    owner: 'views',
    retiredAt: '2026-11-28',
  },
  /** The analytic view is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'quality_attribution': {
    owner: 'views',
    retiredAt: '2026-11-28',
  },
  /** The analytic view is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'quality_correlation': {
    owner: 'views',
    retiredAt: '2026-11-28',
  },
  /** The analytic view is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'quality_hints': {
    owner: 'views',
    retiredAt: '2026-11-28',
  },
  /** The analytic view is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'session_provenance': {
    owner: 'views',
    retiredAt: '2026-11-28',
  },
  /** The analytic view is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'team_performance': {
    owner: 'views',
    retiredAt: '2026-11-28',
  },
  /** The workflow view is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'delegation_readiness': {
    owner: 'views',
    retiredAt: '2026-11-28',
  },
  /** The workflow view is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'delegation_timeline': {
    owner: 'views',
    retiredAt: '2026-11-28',
  },
  /** The workflow view is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'invariants_effective': {
    owner: 'views',
    retiredAt: '2026-11-28',
  },
  /** The workflow view is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'pipeline': {
    owner: 'views',
    retiredAt: '2026-11-28',
  },
  /** The workflow view is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'shepherd_status': {
    owner: 'views',
    retiredAt: '2026-11-28',
  },
  /** The workflow view is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'stack_status': {
    owner: 'views',
    retiredAt: '2026-11-28',
  },
  /** The workflow view is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'synthesis_readiness': {
    owner: 'views',
    retiredAt: '2026-11-28',
  },
  /** The workflow view is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'tasks': {
    owner: 'views',
    retiredAt: '2026-11-28',
  },
  /** The workflow view is retired. The retired-action table refuses a call of it before dispatch, so it declares no schema. */
  'workflow_status': {
    owner: 'views',
    retiredAt: '2026-11-28',
  },
});

/**
 * The union of the allowlisted ids. {@link vacuityWaiver} takes this union, so the allowlist can only shrink at compile time.
 */
export type VacuityWaiverId = keyof typeof VACUITY_ALLOWLIST;

/** Every seeded id, sorted — the ratchet's population. */
export const VACUITY_ALLOWLIST_IDS: readonly string[] = Object.freeze(
  Object.keys(VACUITY_ALLOWLIST).sort(),
);

/** Every retired id, sorted — the other half of the frozen seed key set. */
export const VACUITY_RETIRED_IDS: readonly string[] = Object.freeze(
  Object.keys(VACUITY_RETIRED).sort(),
);
