import { describe, it, expect } from 'vitest';
import { deriveBoundaryTouching, deriveRiskTier, type TaskInput } from '../../../src/verbs/prepare/task-risk.js';
import { resolvePolicySkip } from '../../../src/verbs/gates/gate-utils.js';
import type { RunbookDefinition, RunbookStep } from '../../../src/runbooks/types.js';
import { findActionInRegistry } from '../../../src/registry.js';
import {
  TASK_COMPLETION,
  TASK_FIX,
  ALL_RUNBOOKS,
} from '../../../src/runbooks/definitions.js';

/** A runbook completes a task when one of its steps calls `task_complete`. */
function completesATask(runbook: RunbookDefinition): boolean {
  return runbook.steps.some((step) => step.action === 'task_complete');
}

/** The params that run the static-analysis gate in the agent worktree and bind its record to the task. */
const TASK_TREE_BINDING: Readonly<Record<string, string>> = {
  repoRoot: 'auto',
  worktreePath: '<worktreePath>',
  taskId: '<taskId>',
};

/**
 * Why the static-analysis step of a completion runbook does not bind the task and the worktree.
 * The template vars must hold `taskId` and `worktreePath`, and the step must bind each param of the task-tree binding.
 */
function unboundStaticAnalysis(runbook: RunbookDefinition): readonly string[] {
  const problems: string[] = [];
  const missingVars = ['taskId', 'worktreePath'].filter((name) => !runbook.templateVars.includes(name));
  if (missingVars.length > 0) problems.push(`${runbook.id}: templateVars lack ${missingVars.join(', ')}`);
  const step = runbook.steps.find((candidate) => candidate.action === 'check_static_analysis');
  if (step === undefined) return [...problems, `${runbook.id}: no check_static_analysis step`];
  const unbound = Object.entries(TASK_TREE_BINDING)
    .filter(([key, value]) => step.params?.[key] !== value)
    .map(([key]) => key);
  if (unbound.length > 0) {
    problems.push(`${runbook.id}: the check_static_analysis step does not bind ${unbound.join(', ')}`);
  }
  return problems;
}

describe('Runbook definitions', () => {
  it('AllRunbooks_HaveUniqueIds', () => {
    const ids = ALL_RUNBOOKS.map(r => r.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('AllRunbooks_HaveAtLeastOneStep', () => {
    for (const rb of ALL_RUNBOOKS) {
      expect(rb.steps.length, `${rb.id} should have steps`).toBeGreaterThan(0);
    }
  });

  it('AllRunbooks_HaveNonEmptyTemplateVars', () => {
    for (const rb of ALL_RUNBOOKS) {
      expect(rb.templateVars.length, `${rb.id} should have templateVars`).toBeGreaterThan(0);
    }
  });

  it('AllRunbooks_StepsHaveValidOnFail', () => {
    const validValues = new Set(['stop', 'continue', 'retry']);
    for (const rb of ALL_RUNBOOKS) {
      for (const step of rb.steps) {
        expect(validValues.has(step.onFail), `${rb.id} step ${step.action} has invalid onFail: ${step.onFail}`).toBe(true);
      }
    }
  });

  it('TaskCompletion_HasFiveSteps_TaskCompleteTerminal', () => {
    expect(TASK_COMPLETION.steps).toHaveLength(5);
    expect(TASK_COMPLETION.steps[0].action).toBe('check_contract_drift');
    expect(TASK_COMPLETION.steps[1].action).toBe('check_mock_boundary');
    expect(TASK_COMPLETION.steps[2].action).toBe('check_integration_suite');
    expect(TASK_COMPLETION.steps[3].action).toBe('check_static_analysis');
    expect(TASK_COMPLETION.steps[4].action).toBe('task_complete');
    expect(TASK_COMPLETION.phase).toBe('delegate');
  });

  it('TaskFixRunbook_HasCorrectPhase_Delegate', () => {
    expect(TASK_FIX.phase).toBe('delegate');
  });

  it('TaskFixRunbook_FirstStepIsResumeOrSpawn_NativeTask', () => {
    expect(TASK_FIX.steps[0].tool).toBe('native:Task');
    expect(TASK_FIX.steps[0].action).toBe('resume_or_spawn');
  });

  /**
   * The fix chain runs static analysis before `task_complete`. It holds no retired gate:
   * neither the TDD-compliance gate nor the source-revert kill probe.
   */
  it('TaskFixRunbook_RunsStaticAnalysisBeforeCompletion_NoRetiredGate', () => {
    const actions = TASK_FIX.steps.map(s => s.action);
    expect(actions).not.toContain('check_tdd_compliance');
    expect(actions).not.toContain('check_test_adequacy');
    const staticIndex = actions.indexOf('check_static_analysis');
    const completeIndex = actions.indexOf('task_complete');
    expect(staticIndex).toBeGreaterThan(-1);
    expect(staticIndex).toBeLessThan(completeIndex);
  });

  it('TaskFixRunbook_TemplateVarsIncludeAgentId_ForResume', () => {
    expect(TASK_FIX.templateVars).toContain('agentId');
  });

  it('AllRunbooks_Count', () => {
    expect(ALL_RUNBOOKS).toHaveLength(2);
  });

  /** The harness opens the pull request, so no runbook compiles synthesis closeout or names a provider writer. */
  it('SynthesisCloseout_IsNoLongerARunbook', () => {
    expect(ALL_RUNBOOKS.map((runbook) => runbook.id)).not.toContain('synthesis-closeout');
    const actions = ALL_RUNBOOKS.flatMap((runbook) => runbook.steps.map((step) => step.action));
    for (const writer of ['create_pr', 'merge_pr', 'add_pr_comment', 'create_issue']) {
      expect(actions).not.toContain(writer);
    }
  });

  /**
   * `check_static_analysis` must run in the agent worktree, not in the orchestrator
   * directory. The gate resolves the worktree from `repoRoot: 'auto'` and
   * `worktreePath`. Thus the runbook must declare the `worktreePath` variable, and the
   * step must bind both params.
   */
  it('TaskCompletionRunbook_StaticAnalysisStep_ReceivesWorktreePath', () => {
    expect(TASK_COMPLETION.templateVars).toContain('worktreePath');

    const staticStep = TASK_COMPLETION.steps.find(
      (s) => s.action === 'check_static_analysis',
    );
    expect(staticStep, 'task-completion must have a check_static_analysis step').toBeDefined();

    const params = staticStep?.params as
      | { repoRoot?: unknown; worktreePath?: unknown }
      | undefined;
    expect(params, 'check_static_analysis step must pre-fill params').toBeDefined();
    expect(params?.repoRoot).toBe('auto');
    expect(params?.repoRoot).not.toBe('.');
    expect(params?.worktreePath).toBe('<worktreePath>');
  });

  /**
   * `task_complete` accepts only a passing gate runner record that names the task.
   * Thus the static-analysis step of each completion runbook binds `<taskId>` and runs
   * in the agent worktree. Without the binding, an agent that follows the runbook runs
   * the gate for no task, and `task_complete` then refuses the task. The list of completion
   * runbooks comes from `ALL_RUNBOOKS`, so a new runbook that completes a task is checked too.
   */
  it('CompletionRunbooks_StaticAnalysisStep_BindsTheTaskAndTheWorktree', () => {
    const completionRunbooks = ALL_RUNBOOKS.filter(completesATask);
    expect(completionRunbooks.map((runbook) => runbook.id)).toEqual(
      expect.arrayContaining([TASK_COMPLETION.id, TASK_FIX.id]),
    );
    expect(completionRunbooks.length).toBeGreaterThanOrEqual(2);
    expect(completionRunbooks.flatMap(unboundStaticAnalysis)).toEqual([]);
  });

  /**
   * The judge of the case above names a completion runbook whose static-analysis step binds no task, or that has no
   * such step. A runbook that does not complete a task is not judged.
   */
  it('CompletionRunbooks_SeededUnboundStep_IsNamed', () => {
    const unbound: RunbookDefinition = {
      ...TASK_FIX,
      id: 'seeded-unbound',
      steps: TASK_FIX.steps.map((step) =>
        step.action === 'check_static_analysis' ? { tool: step.tool, action: step.action, onFail: step.onFail } : step,
      ),
    };
    const stepless: RunbookDefinition = {
      ...TASK_FIX,
      id: 'seeded-stepless',
      steps: TASK_FIX.steps.filter((step) => step.action !== 'check_static_analysis'),
    };
    const noCompletion: RunbookDefinition = {
      ...unbound,
      id: 'seeded-no-completion',
      steps: unbound.steps.filter((step) => step.action !== 'task_complete'),
    };
    const seeded = [...ALL_RUNBOOKS, unbound, stepless, noCompletion];
    expect(seeded.filter(completesATask).flatMap(unboundStaticAnalysis)).toEqual([
      'seeded-unbound: the check_static_analysis step does not bind repoRoot, worktreePath, taskId',
      'seeded-stepless: no check_static_analysis step',
    ]);
  });

  /** The source-revert kill probe is retired. The registry does not hold it, and no runbook step names it. */
  it('RetiredKillProbe_IsInNoRunbookAndNotRegistered', () => {
    expect(findActionInRegistry('exarchos_orchestrate', 'check_test_adequacy')).toBeUndefined();
    const probeSteps = ALL_RUNBOOKS.flatMap((runbook) =>
      runbook.steps.filter((step) => step.action === 'check_test_adequacy').map(() => runbook.id));
    expect(probeSteps).toEqual([]);
  });

  /**
   * `task_complete` must be the last step. If a blocking gate follows it, the record
   * can show a complete task that then fails that gate.
   */
  it('DelegateRunbook_TaskComplete_FollowsEveryBlockingPerTaskGate', () => {
    const actions = TASK_COMPLETION.steps.map((s) => s.action);
    const completeIndex = actions.indexOf('task_complete');

    expect(completeIndex, 'task-completion must retain a task_complete step').toBeGreaterThan(-1);
    expect(completeIndex).toBe(TASK_COMPLETION.steps.length - 1);

    const blockingAfterComplete = TASK_COMPLETION.steps
      .slice(completeIndex + 1)
      .filter((step) => step.onFail === 'stop');
    expect(
      blockingAfterComplete.map((step) => step.action),
      'no blocking per-task gate may run after task_complete',
    ).toEqual([]);
  });

});

/** A task fixture with no tier field. The production heuristic derives the tier, as it does for `LOW_TASK`. */
const HIGH_BOUNDARY_TASK: TaskInput = {
  id: 'T-high',
  title: 'Rework the published API contract',
  files: ['src/api/openapi.yaml'],
  testLayer: 'integration',
};

const LOW_TASK: TaskInput = {
  id: 'T-low',
  title: 'Refresh the onboarding docs',
  files: ['docs/onboarding.md'],
};

/** The verification terms that prepare freezes for one task: its id, its risk tier and its boundary flag. */
interface TaskStamp {
  readonly taskId: string;
  readonly riskTier: 'low' | 'medium' | 'high';
  readonly boundaryTouching: boolean;
}

/** Derives the stamp of one task as prepare does when it freezes the verification terms. */
function freezeDelegationStamp(task: TaskInput): TaskStamp {
  return { taskId: task.id, riskTier: deriveRiskTier(task), boundaryTouching: deriveBoundaryTouching(task) };
}

/** The dispatch variables for a task: the task id and the two stamp fields from the classification, and sample task coordinates. */
function dispatchVarsFrom(stamp: TaskStamp): Readonly<Record<string, unknown>> {
  return {
    taskId: stamp.taskId,
    featureId: 'wc-t04',
    streamId: 'wc-t04',
    branch: `task/${stamp.taskId}`,
    agentId: `agent-${stamp.taskId}`,
    failureContext: 'previous attempt failed',
    worktreePath: `/tmp/worktrees/${stamp.taskId}`,
    riskTier: stamp.riskTier,
    boundaryTouching: stamp.boundaryTouching,
  };
}

/**
 * Fills the `<var>` placeholders of a step from the dispatch variables, in place of
 * the orchestrator. It throws for a placeholder that is not a declared
 * `templateVar`, because the orchestrator has no contract to supply that value.
 */
function fillStepParams(
  runbook: RunbookDefinition,
  step: RunbookStep,
  vars: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> {
  const filled: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(step.params ?? {})) {
    const placeholder =
      typeof value === 'string' && value.startsWith('<') && value.endsWith('>')
        ? value.slice(1, -1)
        : null;
    if (placeholder === null) {
      filled[key] = value;
      continue;
    }
    if (!runbook.templateVars.includes(placeholder)) {
      throw new Error(
        `runbook '${runbook.id}' step '${step.action}' references <${placeholder}>, ` +
          `which is not a declared templateVar — the orchestrator cannot supply it`,
      );
    }
    filled[key] = vars[placeholder];
  }
  return filled;
}

/** Returns the params that the gate gets from the integration-suite step of a runbook. */
function dispatchSuiteParams(
  runbook: RunbookDefinition,
  stamp: TaskStamp,
): Readonly<Record<string, unknown>> {
  const step = runbook.steps.find((s) => s.action === 'check_integration_suite');
  if (!step) throw new Error(`runbook '${runbook.id}' has no check_integration_suite step`);
  return fillStepParams(runbook, step, dispatchVarsFrom(stamp));
}

/**
 * Prepare freezes `riskTier` and `boundaryTouching` for each task. In
 * these tests the production derivation makes the stamp, the runbook `templateVars`
 * and step `params` carry it, and the production policy reads it. No test gives a
 * tier to the gate by hand: each tier that reaches the gate comes from the stamp.
 */
describe('DR-3 — delegation stamp threading (prepare → runbook → gate)', () => {
  /**
   * Without `boundaryTouching`, `resolvePolicySkip` returns null for any tier. The gate then runs and does not skip by policy.
   * The integration-suite step binds both stamp fields, so a dispatched step never reaches this case.
   */
  it('DelegationStamp_MissingBoundaryTouching_GivesNoPolicySkip', () => {
    const stamp = freezeDelegationStamp(LOW_TASK);
    expect(resolvePolicySkip({ gateName: 'check_integration_suite', riskTier: stamp.riskTier })).toBeNull();
    expect(resolvePolicySkip({ gateName: 'check_integration_suite', riskTier: stamp.riskTier, boundaryTouching: stamp.boundaryTouching }))
      .not.toBeNull();
  });

  /**
   * The gate gets the frozen tier through the runbook step. The high-tier task keeps the integration suite, and the
   * low-tier task skips it by policy. Both dispatches use the same step and the same fill, so only the stamp can cause
   * the different routes.
   */
  it('TaskCompletion_DelegationStamp_DeliversRiskTierToGate', () => {
    const highStamp = freezeDelegationStamp(HIGH_BOUNDARY_TASK);
    const highParams = dispatchSuiteParams(TASK_COMPLETION, highStamp);
    expect(highStamp.riskTier).toBe('high');
    expect(highParams['riskTier']).toBe(highStamp.riskTier);
    expect(highParams['boundaryTouching']).toBe(highStamp.boundaryTouching);
    expect(resolvePolicySkip({
      gateName: 'check_integration_suite',
      riskTier: highParams['riskTier'] as 'low' | 'medium' | 'high',
      boundaryTouching: highParams['boundaryTouching'] as boolean,
    })).toBeNull();

    const lowStamp = freezeDelegationStamp(LOW_TASK);
    const lowParams = dispatchSuiteParams(TASK_COMPLETION, lowStamp);
    expect(lowParams['riskTier']).toBe(lowStamp.riskTier);
    expect(lowStamp.riskTier).not.toBe(highStamp.riskTier);
    const routed = resolvePolicySkip({
      gateName: 'check_integration_suite',
      riskTier: lowParams['riskTier'] as 'low' | 'medium' | 'high',
      boundaryTouching: lowParams['boundaryTouching'] as boolean,
    });
    expect(routed?.reason).toContain(`riskTier='${lowStamp.riskTier}'`);
    expect(routed?.reason).toContain(`boundaryTouching=${lowStamp.boundaryTouching}`);

    expect(Object.keys(highParams).sort()).toEqual(Object.keys(lowParams).sort());
    expect(highParams['repoRoot']).toBe(lowParams['repoRoot']);
  });
});
