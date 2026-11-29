/**
 * The closed table of retired actions. The registry and the generated contracts do not hold a retired action.
 * The CLI and MCP adapters read this table before contract or schema validation.
 * A retired call gets the code and the message of its row.
 * It makes no claim, configuration read, event append or process start.
 */
import type { ToolResult } from '../format.js';

/** One retired action: its composite tool, its action name, and the refusal that a call of it gets. */
export interface RetiredAction {
  readonly tool: string;
  readonly action: string;
  readonly code: string;
  readonly message: string;
  /** The top-level CLI verb that the retired action owned, when it had one. A call of that verb gets the same refusal. */
  readonly topLevel?: string;
  /** The command or owner that replaces the retired action. Each successor class has one message. */
  readonly successor?: RetiredActionSuccessor;
  /** The CLI aliases of the action word that the retired action owned. A CLI call of an alias gets the same refusal. */
  readonly aliases?: readonly string[];
}

/** The closed set of successors of an action that the two-verb cut retires. */
export type RetiredActionSuccessor =
  | 'exarchos prepare'
  | 'exarchos settle'
  | 'exarchos describe'
  | 'exarchos export'
  | 'settle internal step'
  | 'prepare plan check'
  | 'skill text'
  | 'harness';

/** The one closed code of each action that the two-verb cut retires. */
export const ACTION_RETIRED = 'ACTION_RETIRED';

/** The one message of each successor class that this table uses. */
const SUCCESSOR_MESSAGES: Readonly<Partial<Record<RetiredActionSuccessor, string>>> = Object.freeze({
  'settle internal step':
    'Exarchos retires this check as a command. Settle runs it as an internal step of the task-completion, task-fix or critic segment. Submit the claim with exarchos settle.',
  'prepare plan check':
    'Exarchos retires this plan check as a command. Prepare runs the typed plan check when it compiles the typed plan. Run exarchos prepare.',
  'skill text':
    'Exarchos retires this action as a command. The skill holds its judgement as text, and the agent applies it with its own tools.',
  'exarchos prepare':
    'Exarchos retires this action as a command. Prepare compiles the tasks, their steps and the workflow block of the typed plan into one capsule. Run exarchos prepare.',
  'exarchos settle':
    'Exarchos retires this action as a command. Settle judges the claims of a batch, runs their steps and records each outcome. Submit the claims with exarchos settle.',
  'exarchos describe':
    'Exarchos retires this action as a command. Read the stored state of a workflow with exarchos describe.',
  'exarchos export':
    'Exarchos retires this action as a command. Read the stored events of a workflow with exarchos export.',
  harness:
    'Exarchos retires this action as a command. The harness owns this work and does it with its own tools.',
});

/**
 * The frozen rows of `actions` of `tool`, each with the code ACTION_RETIRED, the successor and the message of that successor.
 * The default tool is `exarchos_orchestrate`. `aliases` gives the CLI aliases of an action word that had them.
 * `topLevels` gives the top-level CLI verb of an action that had one.
 */
function retiredTo(
  successor: RetiredActionSuccessor,
  actions: readonly string[],
  tool = 'exarchos_orchestrate',
  aliases: Readonly<Record<string, readonly string[]>> = {},
  topLevels: Readonly<Record<string, string>> = {},
): readonly RetiredAction[] {
  const message = SUCCESSOR_MESSAGES[successor];
  if (message === undefined) throw new Error(`the successor '${successor}' has no message`);
  return actions.map((action) => {
    const actionAliases = aliases[action];
    const topLevel = topLevels[action];
    return Object.freeze({
      tool, action, code: ACTION_RETIRED, message, successor,
      ...(topLevel === undefined ? {} : { topLevel }),
      ...(actionAliases === undefined ? {} : { aliases: Object.freeze([...actionAliases]) }),
    });
  });
}

/** The checks that settle runs as internal steps of its segments. */
const SETTLE_INTERNAL_STEPS: readonly string[] = [
  'check_contract_drift',
  'check_mock_boundary',
  'check_integration_suite',
  'check_static_analysis',
  'task_complete',
  'check_security_scan',
  'check_invariant_conformance',
  'check_review_verdict',
];

/** The plan checks that prepare runs on the typed plan. Their markdown-parsing handlers are deleted. */
const PREPARE_PLAN_CHECKS: readonly string[] = [
  'check_task_decomposition',
  'check_plan_coverage',
  'spec_coverage_check',
  'check_provenance_chain',
  'generate_traceability',
  'check_exploration_depth',
];

/** The checks and review helpers that retire with their handlers. The skills hold their judgement as text. */
const SKILL_TEXT_CHECKS: readonly string[] = [
  'check_context_economy',
  'check_operational_resilience',
  'check_workflow_determinism',
  'check_convergence',
  'check_design_completeness',
  'check_post_merge',
  'check_event_emissions',
  'check_coverage_thresholds',
  'check_polish_scope',
  'review_diff',
  'verify_worktree',
  'validate_pr_body',
  'debug_review_gate',
  'classify_review_items',
  'verify_worktree_baseline',
  'verify_delegation_saga',
  'post_delegation_check',
  'pre_synthesis_check',
  'needs_schema_sync',
  'verify_doc_links',
  'verify_review_triage',
];

/** The coordination and helper actions whose work prepare compiles into the capsule. */
const PREPARE_COMPILED: readonly string[] = [
  'prepare_delegation',
  'prepare_review',
  'extract_task',
  'task_claim',
  'runbook',
  'discover_bridge',
  'request_synthesize',
  'cutover_readiness',
  'cutover_decide',
];

/** The coordination actions whose work settle judges: the segments of a batch, a corrective batch and the boundary. */
const SETTLE_JUDGED: readonly string[] = [
  'execute_intent',
  'task_fail',
  'extract_fix_tasks',
  'prepare_synthesis',
  'finalize_oneshot',
];

/** The helper actions that only read the stored workflow. */
const DESCRIBE_READS: readonly string[] = ['reconcile_state'];

/** The helper actions whose judgement the skills hold as text. The invariants skill edits the catalog file and runs exarchos doctor. */
const SKILL_TEXT_HELPERS: readonly string[] = [
  'review_triage',
  'select_debug_track',
  'investigation_timer',
  'assess_refactor_scope',
  'invariants_add',
  'invariants_amend',
  'invariants_scaffold',
];

/** The actions whose work the harness owns: its agent definitions, pull request stacks and the removal of abandoned workflows. */
const HARNESS_OWNED: readonly string[] = ['agent_spec', 'stack_place', 'prune_stale_workflows'];

/** The workflow actions whose start and plan facts the typed plan of prepare carries. A new workflow starts only through prepare. */
const WORKFLOW_PREPARE_COMPILED: readonly string[] = ['init', 'update'];

/** The workflow action whose phase move a settlement makes. No operator call moves the phase. */
const WORKFLOW_SETTLE_JUDGED: readonly string[] = ['transition'];

/** The workflow actions that only read the stored workflow. */
const WORKFLOW_DESCRIBE_READS: readonly string[] = ['get', 'rehydrate', 'reconcile'];

/** The CLI aliases of the retired workflow reads. The published `exarchos wf status` command was the alias of get. */
const WORKFLOW_DESCRIBE_READ_ALIASES: Readonly<Record<string, readonly string[]>> = Object.freeze({ get: ['status'] });

/** The workflow actions whose work the harness owns: an abandoned workflow is an inert stream, and the harness owns session resume. */
const WORKFLOW_HARNESS_OWNED: readonly string[] = ['cancel', 'cleanup', 'checkpoint'];

/** The generic event writers. Settle records each outcome, and no caller appends a guard fact. */
const EVENT_SETTLE_JUDGED: readonly string[] = ['append', 'batch_append'];

/** The generic event read. The stored events stay readable as data through export. */
const EVENT_EXPORT_READS: readonly string[] = ['query'];

/** The analytic views. Each folds stored events, and the stored events stay readable as data through export. */
const VIEW_EXPORT_READS: readonly string[] = [
  'code_quality',
  'convergence',
  'eval_results',
  'gate_reliability',
  'provenance',
  'quality_attribution',
  'quality_correlation',
  'quality_hints',
  'session_provenance',
  'team_performance',
  'telemetry',
];

/** The workflow views that read one stored workflow. exarchos describe reads the stored state of one workflow. */
const VIEW_DESCRIBE_READS: readonly string[] = [
  'delegation_readiness',
  'delegation_timeline',
  'invariants_effective',
  'shepherd_status',
  'stack_status',
  'synthesis_readiness',
  'tasks',
  'workflow_status',
];

/** The cross-workflow and liveness views. Each folds stored rows, and the stored rows stay readable as data through export. */
const VIEW_EXPORT_FOLDS: readonly string[] = ['pipeline', 'ps', 'wait', 'worktrees'];

/** The top-level CLI verbs of the retired liveness views. A call of `exarchos ps` or `exarchos wait` gets the refusal of its row. */
const VIEW_EXPORT_ALIASES = Object.freeze({ pipeline: ['ls'] });

const VIEW_TOP_LEVELS: Readonly<Record<string, string>> = Object.freeze({ ps: 'ps', wait: 'wait' });

/** The remote sync trigger. No remote service is in Exarchos, so the harness owns any replication. */
const SYNC_HARNESS_OWNED: readonly string[] = ['now'];

/** The one closed code of a retired write that the harness now owns. Provider writes, worktree provisioning and local merges share it. */
const PROVIDER_WRITE_RETIRED = 'PROVIDER_WRITE_RETIRED';

/** The one message of a retired provider write. It names the harness as the owner of the write. */
const PROVIDER_WRITE_MESSAGE =
  'Exarchos retires pull request and issue writes. The harness opens, merges and comments on pull requests and opens issues with its own tools.';

/** The one code of a retired provider read. */
const PROVIDER_READ_RETIRED = 'PROVIDER_READ_RETIRED';

/** The one message of a retired provider read. It names the harness as the owner of the read. */
const PROVIDER_READ_MESSAGE =
  'Exarchos retires pull request, CI and review comment reads. The harness reads pull requests, CI checks and review comments with its own tools.';

/** The one message of a retired worktree provisioning action. It names the harness as the owner of worktree setup and removal. */
const WORKTREE_PROVISIONING_MESSAGE =
  'Exarchos retires worktree provisioning. The harness creates task worktrees and removes them from disk with its own tools.';

/** The one message of a retired local merge action. It names the harness as the owner of the landing and settle as its observer. */
const MERGE_LANDING_MESSAGE =
  'Exarchos retires local merges. The harness lands the accepted head on the integration branch with its own tools. Settle observes the landing by ancestry.';

/** The closed table. Each row names one pair of tool and action, and no registered action is in it. */
export const RETIRED_ACTIONS: readonly RetiredAction[] = Object.freeze([
  Object.freeze({
    tool: 'exarchos_orchestrate',
    action: 'mutation-adequacy',
    code: 'MUTATION_TESTING_RETIRED',
    message:
      'Exarchos retires mutation testing. A provisioned verifier runs no mutation adequacy check, and no local Stryker run replaces it.',
  }),
  Object.freeze({
    tool: 'exarchos_orchestrate',
    action: 'check_test_adequacy',
    code: 'TEST_ADEQUACY_RETIRED',
    message:
      'Exarchos retires the source-revert kill probe. No per-task gate reverts the source to judge the tests. ' +
      'Use testgen and the test-campaign skill to build and judge tests for a correctness obligation.',
  }),
  ...['create_pr', 'merge_pr', 'add_pr_comment', 'create_issue'].map((action) => Object.freeze({
    tool: 'exarchos_orchestrate',
    action,
    code: PROVIDER_WRITE_RETIRED,
    message: PROVIDER_WRITE_MESSAGE,
  })),
  ...['check_ci', 'list_prs', 'get_pr_comments', 'check_pr_comments', 'check_coderabbit', 'validate_pr_stack', 'assess_stack'].map((action) => Object.freeze({
    tool: 'exarchos_orchestrate',
    action,
    code: PROVIDER_READ_RETIRED,
    message: PROVIDER_READ_MESSAGE,
  })),
  ...['setup_worktree', 'prune_worktrees'].map((action) => Object.freeze({
    tool: 'exarchos_orchestrate',
    action,
    code: PROVIDER_WRITE_RETIRED,
    message: WORKTREE_PROVISIONING_MESSAGE,
  })),
  Object.freeze({
    tool: 'exarchos_orchestrate',
    action: 'merge_orchestrate',
    code: PROVIDER_WRITE_RETIRED,
    message: MERGE_LANDING_MESSAGE,
    topLevel: 'merge-orchestrate',
  }),
  Object.freeze({
    tool: 'exarchos_orchestrate',
    action: 'serialize_merge',
    code: PROVIDER_WRITE_RETIRED,
    message: MERGE_LANDING_MESSAGE,
  }),
  ...['acquire_worktree', 'release_worktree', 'reconcile_worktrees'].map((action) => Object.freeze({
    tool: 'exarchos_orchestrate',
    action,
    code: PROVIDER_WRITE_RETIRED,
    message: WORKTREE_PROVISIONING_MESSAGE,
  })),
  ...retiredTo('settle internal step', SETTLE_INTERNAL_STEPS),
  ...retiredTo('prepare plan check', PREPARE_PLAN_CHECKS),
  ...retiredTo('skill text', SKILL_TEXT_CHECKS),
  ...retiredTo('exarchos prepare', PREPARE_COMPILED),
  ...retiredTo('exarchos settle', SETTLE_JUDGED),
  ...retiredTo('exarchos describe', DESCRIBE_READS),
  ...retiredTo('skill text', SKILL_TEXT_HELPERS),
  ...retiredTo('harness', HARNESS_OWNED),
  ...retiredTo('exarchos prepare', WORKFLOW_PREPARE_COMPILED, 'exarchos_workflow'),
  ...retiredTo('exarchos settle', WORKFLOW_SETTLE_JUDGED, 'exarchos_workflow'),
  ...retiredTo('exarchos describe', WORKFLOW_DESCRIBE_READS, 'exarchos_workflow', WORKFLOW_DESCRIBE_READ_ALIASES),
  ...retiredTo('harness', WORKFLOW_HARNESS_OWNED, 'exarchos_workflow'),
  ...retiredTo('exarchos settle', EVENT_SETTLE_JUDGED, 'exarchos_event'),
  ...retiredTo('exarchos export', EVENT_EXPORT_READS, 'exarchos_event'),
  ...retiredTo('exarchos export', VIEW_EXPORT_READS, 'exarchos_view'),
  ...retiredTo('exarchos describe', VIEW_DESCRIBE_READS, 'exarchos_view'),
  ...retiredTo('exarchos export', VIEW_EXPORT_FOLDS, 'exarchos_view', VIEW_EXPORT_ALIASES, VIEW_TOP_LEVELS),
  ...retiredTo('exarchos describe', ['topology'], 'exarchos_workflow', {}, { topology: 'topology' }),
  ...retiredTo('harness', SYNC_HARNESS_OWNED, 'exarchos_sync'),
]);

/** The row that a call of `tool` with `args` names, or undefined when `args` names no retired action. */
export function retiredActionOf(tool: string, args: unknown): RetiredAction | undefined {
  if (typeof args !== 'object' || args === null || !('action' in args)) return undefined;
  const { action } = args;
  return RETIRED_ACTIONS.find((entry) => entry.tool === tool && entry.action === action);
}

/** The failed result of a retired call. It carries the code and the message of the row. */
export function retiredActionResult(entry: RetiredAction): ToolResult {
  return { success: false, error: { code: entry.code, message: entry.message } };
}
