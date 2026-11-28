import type { RunbookDefinition } from './types.js';

/**
 * Returns the runbook unchanged. The `const` type parameter keeps each step action as a literal type,
 * so a reader can name the closed set of leaves of the runbook.
 */
function literalRunbook<const Runbook extends RunbookDefinition>(runbook: Runbook): Runbook {
  return runbook;
}

/**
 * The params of the static-analysis step of each completion runbook. `repoRoot: 'auto'` and the `<worktreePath>` variable run the gate in the agent worktree.
 * The `<taskId>` variable binds the gate record to the task. The refusal of `task_complete` builds its rerun from these params.
 */
export const STATIC_ANALYSIS_STEP_PARAMS: Readonly<Record<'repoRoot' | 'worktreePath' | 'taskId', string>> = {
  repoRoot: 'auto',
  worktreePath: '<worktreePath>',
  taskId: '<taskId>',
};

export const TASK_COMPLETION = literalRunbook({
  id: 'task-completion',
  phase: 'delegate',
  description: 'Complete a task after every blocking per-task gate has passed.',
  steps: [
    /**
     * Contract-drift gate. It regenerates the schema bindings, typechecks them, and
     * diffs them against the merge base for breaking changes. When no contract tool
     * resolves, it gives an advisory pass, so `stop` halts only on breaking drift.
     * `baseBranch: '<baseRef>'` measures the diff from the task base.
     */
    { tool: 'exarchos_orchestrate', action: 'check_contract_drift', onFail: 'stop',
      params: { repoRoot: 'auto', worktreePath: '<worktreePath>',
        riskTier: '<riskTier>', boundaryTouching: '<boundaryTouching>', baseBranch: '<baseRef>' },
      note: 'contract gate: codegen → typecheck → breaking-diff vs merge-base; advisory-skips when no contract tool resolves' },
    /**
     * Advisory mock-boundary gate. It flags mocks of unowned dependencies in new
     * test hunks. An unowned mock with a `reason` can be correct, so the gate does
     * not block. The policy runs it only for a boundary-touching medium or high task.
     * `baseBranch: '<baseRef>'` takes the new test hunks from the task base, not from `main`.
     */
    { tool: 'exarchos_orchestrate', action: 'check_mock_boundary', onFail: 'continue',
      params: { repoRoot: 'auto', worktreePath: '<worktreePath>',
        riskTier: '<riskTier>', boundaryTouching: '<boundaryTouching>', baseBranch: '<baseRef>' },
      note: 'ADVISORY (SIV-4 #1530): flags unowned mocks in new test hunks; steers toward hermetic fixtures' },
    /**
     * Integration-suite gate. It runs the pinned suite against the agent worktree, so a task
     * that breaks a test outside its own scope halts here. The policy runs it only for a
     * high-tier task, and each other tier records a skip. Static analysis stays last, because
     * `task_complete` and the trace read its row.
     */
    { tool: 'exarchos_orchestrate', action: 'check_integration_suite', onFail: 'stop',
      params: { repoRoot: 'auto', worktreePath: '<worktreePath>',
        riskTier: '<riskTier>', boundaryTouching: '<boundaryTouching>', baseBranch: '<baseRef>' },
      note: 'high-tier leaf: runs the pinned suite and judges its exit code; any other tier skips by policy' },
    /**
     * Static-analysis gate. `repoRoot: 'auto'` and the `<worktreePath>` variable
     * make it run in the agent worktree, not in the orchestrator directory. The
     * `<taskId>` variable binds the gate record to the task. `task_complete`
     * accepts only a passing gate runner record for that task.
     */
    { tool: 'exarchos_orchestrate', action: 'check_static_analysis', onFail: 'stop',
      params: STATIC_ANALYSIS_STEP_PARAMS,
      note: '#1330: run against the agent worktree via repoRoot:auto + worktreePath template var. Run it per task with taskId: task_complete reads only the run for that task' },
    /**
     * Terminal step. All blocking per-task gates must pass before it. The
     * cumulative integration suite also runs once per wave in `AGENT_TEAMS_SAGA`.
     */
    { tool: 'exarchos_orchestrate', action: 'task_complete', onFail: 'stop',
      note: 'WFQ-004: terminal step — no blocking per-task gate may follow it' },
  ],
  templateVars: ['taskId', 'featureId', 'streamId', 'branch', 'worktreePath',
    /** The stamp from `prepare_delegation` and the task base, for the `<riskTier>`, `<boundaryTouching>` and `<baseRef>` placeholders. */
    'riskTier', 'boundaryTouching', 'baseRef'],
  /**
   * Each `check_*` gate goes through the durable gate runner. The runner emits
   * `gate.executed` from the `admission.evidence-recorded` record that it writes.
   */
  autoEmits: ['admission.evidence-recorded', 'gate.executed', 'task.completed'],
});

/**
 * The critic segment that settle runs for the critic claim of a compiler 9 batch, at the integration tip that its gate observed.
 * The three leaves carry over the local leaves of the deleted quality-evaluation runbook. Settle computes the diff from the capsule base to the tip.
 * No caller supplies the diff. The segment fails on any review verdict other than APPROVED.
 * Settle runs the leaves in process and appends no row, so the runbook is internal and is not in {@link ALL_RUNBOOKS}.
 */
export const CRITIC_STAGE = literalRunbook({
  id: 'critic-stage',
  phase: 'review',
  description: 'Judge the critic claim of a batch at the observed integration tip.',
  steps: [
    /** Advisory security scan of the added lines of the diff. Its findings do not stop the segment. */
    { tool: 'exarchos_orchestrate', action: 'check_security_scan', onFail: 'continue',
      note: 'advisory: scans the added lines of the capsule-base-to-tip diff' },
    /**
     * Invariant-conformance leaf. It evaluates the check-mode trees of the pinned review invariants on the diff from the capsule base to the tip.
     * A blocking violation gives a HIGH finding, so the leaf fails.
     */
    { tool: 'exarchos_orchestrate', action: 'check_invariant_conformance', onFail: 'stop',
      note: 'check-mode trees of the pinned invariants on the settle-computed diff; audit-mode entries stay with the reviewer' },
    /** The review verdict of the critic claim counts. Each verdict other than APPROVED fails the leaf. */
    { tool: 'exarchos_orchestrate', action: 'check_review_verdict', onFail: 'stop',
      note: 'computeVerdict on the critic claim counts' },
  ],
  templateVars: ['featureId', 'stageId', 'reviewedTip', 'high', 'medium', 'low'],
  autoEmits: [],
});

export const TASK_FIX: RunbookDefinition = {
  id: 'task-fix',
  phase: 'delegate',
  description: 'Fix a failed task. Platforms with resume use agent context continuity; others dispatch fixer agent with failure context from event store.',
  steps: [
    { tool: 'native:Task', action: 'resume_or_spawn', onFail: 'stop',
      params: {
        resumeAgent: 'agentId',
        fallbackAgent: 'fixer',
      },
      note: 'CC: resume agentId with full context. Others: agent_spec("fixer") + fresh dispatch.' },
    /**
     * Static-analysis gate, as in `TASK_COMPLETION`. It runs in the agent worktree
     * and binds its record to the task, so `task_complete` can accept the fix.
     */
    { tool: 'exarchos_orchestrate', action: 'check_static_analysis', onFail: 'stop',
      params: STATIC_ANALYSIS_STEP_PARAMS,
      note: 'run per task with taskId in the agent worktree: task_complete reads only the run for that task' },
    { tool: 'exarchos_orchestrate', action: 'task_complete', onFail: 'stop' },
  ],
  templateVars: ['taskId', 'featureId', 'streamId', 'branch', 'agentId', 'failureContext', 'worktreePath'],
  /** The gate goes through the durable gate runner. See `TASK_COMPLETION.autoEmits`. */
  autoEmits: ['admission.evidence-recorded', 'gate.executed', 'task.completed'],
};

/** The runbooks that compile to a settle segment. The critic stage compiles through its own reader. */
export const ALL_RUNBOOKS: readonly RunbookDefinition[] = [
  TASK_COMPLETION,
  TASK_FIX,
];
