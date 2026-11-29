/**
 * The step locator classifies the step of a phase from the data of a registered definition.
 *
 * A task-batch step is a `skill` step of the step type `IMPLEMENT`, with an exit gate or approval that requires every task.
 * The cases read the five built-in definitions and clones of the fixture user definition. Each clone passes the user rules first.
 * The class table of the 45 built-in steps is written by hand in this file, from a read of the five definition files.
 *
 * @oracle-sources: ../../../../src/verbs/prepare/step-locator.ts, the class table of the five built-in steps written in this file
 */

import { describe, expect, it } from 'vitest';

import {
  classifyStep, compilableSteps, locateStages, locateStep, locateWorkflowStages, stageKindOf,
} from '../../../../src/verbs/prepare/step-locator.js';
import {
  BUILT_IN_WORKFLOW_TYPES,
  builtInDefinition,
  type BuiltInWorkflowType,
} from '../../../../src/workflow/definitions/built-in.js';
import type { ExarchosDefinition } from '../../../../src/workflow/definitions/extension.js';
import { checkUserDefinition } from '../../../../src/workflow/definitions/user.js';
import { releaseCheckDefinition } from '../../../helpers/definitions/user-definition.js';

/** The classes of the steps of one built-in type: the two compile classes by id, and the two other classes by count. */
interface ClassRow {
  readonly taskBatch: readonly string[];
  readonly singleAgent: readonly string[];
  readonly notAnImplementStep: number;
  readonly terminalStep: number;
}

/** The class table of the 45 built-in steps, written by hand from the five definition files. */
const CLASS_TABLE: Readonly<Record<BuiltInWorkflowType, ClassRow>> = {
  feature: { taskBatch: ['delegate'], singleAgent: [], notAnImplementStep: 5, terminalStep: 2 },
  debug: { taskBatch: [], singleAgent: ['debug-implement', 'hotfix-implement'], notAnImplementStep: 9, terminalStep: 2 },
  refactor: { taskBatch: ['overhaul-delegate'], singleAgent: ['polish-implement'], notAnImplementStep: 10, terminalStep: 2 },
  oneshot: { taskBatch: [], singleAgent: ['implementing'], notAnImplementStep: 2, terminalStep: 2 },
  discovery: { taskBatch: [], singleAgent: [], notAnImplementStep: 2, terminalStep: 2 },
};

/** The condition that the plan has at least one task and that every task is complete, written by hand. */
function tasksComplete(): Record<string, unknown> {
  return {
    kind: 'all',
    operands: [
      { kind: 'counterCompare', field: 'tasks.count', op: 'gte', value: 1 },
      { kind: 'factEquals', field: 'tasks.allComplete', value: true },
    ],
  };
}

/** True when the value is a plain JSON object. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Returns the value as an object, or throws with its path. */
function recordAt(value: unknown, at: string): Record<string, unknown> {
  if (!isRecord(value)) throw new Error(`${at} is not an object`);
  return value;
}

/** Returns the value as a list, or throws with its path. */
function listAt(value: unknown, at: string): unknown[] {
  if (!Array.isArray(value)) throw new Error(`${at} is not a list`);
  return value;
}

/** The edges of a raw document. */
function edgesOf(document: Record<string, unknown>): Record<string, unknown> {
  return recordAt(recordAt(document.exarchos, 'exarchos').edges, 'exarchos.edges');
}

/** The checked definition of a raw document. A document that fails the user rules fails the case. */
function checked(document: unknown): ExarchosDefinition {
  const result = checkUserDefinition(document);
  if (!result.ok) throw new Error(`the document fails the user rules: ${JSON.stringify(result.findings)}`);
  return result.definition;
}

/** A clone of the fixture whose edge `build->verify` holds the obligation. */
function withBuildObligation(obligation: Record<string, unknown>): ExarchosDefinition {
  const document = structuredClone(releaseCheckDefinition());
  recordAt(edgesOf(document)['build->verify'], 'build->verify').obligation = obligation;
  return checked(document);
}

/** A clone of the fixture whose gate on the edge `build->verify` has the presence. */
function withBuildPresence(presence: Record<string, unknown>): ExarchosDefinition {
  return withBuildObligation({ kind: 'gate', gateId: 'release-tasks', presence });
}

describe('the step locator', () => {
  /** The feature step `delegate` has an exit gate whose presence nests the task condition in an `all` node. */
  it('StepLocator_FeatureDelegate_IsATaskBatch', () => {
    expect(locateStep(builtInDefinition('feature'), 'delegate')).toStrictEqual({
      ok: true,
      step: { stepId: 'delegate', kind: 'task-batch' },
    });
  });

  /** The refactor step `overhaul-delegate` has an exit gate whose presence is the task condition. */
  it('StepLocator_RefactorOverhaulDelegate_IsATaskBatch', () => {
    expect(locateStep(builtInDefinition('refactor'), 'overhaul-delegate')).toStrictEqual({
      ok: true,
      step: { stepId: 'overhaul-delegate', kind: 'task-batch' },
    });
  });

  /** An `IMPLEMENT` step with no exit that requires every task is a single-agent step. The refusal names the compilable steps. */
  it.each<[string, BuiltInWorkflowType, readonly string[]]>([
    ['polish-implement', 'refactor', ['overhaul-delegate']],
    ['debug-implement', 'debug', []],
    ['hotfix-implement', 'debug', []],
    ['implementing', 'oneshot', []],
  ])('StepLocator_%s_IsASingleAgentStep', (stepId, workflowType, compilable) => {
    expect(locateStep(builtInDefinition(workflowType), stepId)).toStrictEqual({
      ok: false,
      rule: 'single-agent-step',
      compilable,
    });
  });

  /** The two non-final discovery steps are `skill` steps of other step types, so each is not an implement step. */
  it('StepLocator_EachDiscoveryStep_IsNotAnImplementStep', () => {
    const discovery = builtInDefinition('discovery');
    const open = discovery.steps.filter((step) => !step.isTerminal).map((step) => step.stepId);

    expect(open).toStrictEqual(['gathering', 'synthesizing']);
    for (const stepId of open) {
      expect(locateStep(discovery, stepId)).toStrictEqual({ ok: false, rule: 'not-an-implement-step', compilable: [] });
    }
  });

  /** A final step is a terminal step, and the refusal names the compilable step of the definition. */
  it('StepLocator_AFinalStep_IsATerminalStep', () => {
    const feature = builtInDefinition('feature');

    expect(locateStep(feature, 'completed')).toStrictEqual({ ok: false, rule: 'terminal-step', compilable: ['delegate'] });
    expect(locateStep(feature, 'cancelled')).toStrictEqual({ ok: false, rule: 'terminal-step', compilable: ['delegate'] });
  });

  /** A phase that names no step of the definition is not a step. */
  it('StepLocator_APhaseOutsideTheDefinition_IsNotAStep', () => {
    expect(locateStep(builtInDefinition('feature'), 'nowhere')).toStrictEqual({
      ok: false,
      rule: 'not-a-step',
      compilable: ['delegate'],
    });
  });

  /** Each built-in step has the class of the table. The totals are 2, 4, 28 and 10 over 44 steps. */
  it('StepLocator_TheClassesOfTheBuiltIns_AreTheTable', () => {
    const totals = new Map<string, number>();
    for (const workflowType of BUILT_IN_WORKFLOW_TYPES) {
      const definition = builtInDefinition(workflowType);
      const ids = new Map<string, string[]>();
      for (const step of definition.steps) {
        const stepClass = classifyStep(definition, step.stepId);
        ids.set(stepClass, [...(ids.get(stepClass) ?? []), step.stepId]);
        totals.set(stepClass, (totals.get(stepClass) ?? 0) + 1);
      }
      const row = {
        taskBatch: ids.get('task-batch') ?? [],
        singleAgent: ids.get('single-agent-step') ?? [],
        notAnImplementStep: ids.get('not-an-implement-step')?.length ?? 0,
        terminalStep: ids.get('terminal-step')?.length ?? 0,
      };
      expect([workflowType, row]).toStrictEqual([workflowType, CLASS_TABLE[workflowType]]);
      expect(compilableSteps(definition)).toStrictEqual(CLASS_TABLE[workflowType].taskBatch);
    }

    expect(Object.fromEntries(totals)).toStrictEqual({
      'task-batch': 2,
      'single-agent-step': 4,
      'not-an-implement-step': 28,
      'terminal-step': 10,
    });
    expect([...totals.values()].reduce((sum, count) => sum + count, 0)).toBe(44);
  });

  /** A task condition under an `any` node does not require every task, so the step is a single-agent step. */
  it('StepLocator_AnExitThatNeedsTasksUnderAny_IsSingleAgent', () => {
    const definition = withBuildPresence({ kind: 'any', operands: [tasksComplete()] });

    expect(locateStep(definition, 'build')).toStrictEqual({ ok: false, rule: 'single-agent-step', compilable: [] });
  });

  /** A task condition under a `not` node does not require every task, so the step is a single-agent step. */
  it('StepLocator_AnExitThatNeedsTasksUnderNot_IsSingleAgent', () => {
    const definition = withBuildPresence({ kind: 'not', operand: tasksComplete() });

    expect(locateStep(definition, 'build')).toStrictEqual({ ok: false, rule: 'single-agent-step', compilable: [] });
  });

  /** A task condition nested in two `all` nodes beside another fact requires every task, so the step is a task batch. */
  it('StepLocator_AnExitThatNeedsTasksInANestedAll_IsATaskBatch', () => {
    const definition = withBuildPresence({
      kind: 'all',
      operands: [
        {
          kind: 'all',
          operands: [{ kind: 'factEquals', field: 'reviews.allPassed', value: true }, tasksComplete()],
        },
      ],
    });

    expect(locateStep(definition, 'build')).toStrictEqual({ ok: true, step: { stepId: 'build', kind: 'task-batch' } });
    expect(compilableSteps(definition)).toStrictEqual(['build']);
  });

  /** The two task clauses in one flat `all` node beside another fact require every task, so the step is a task batch. */
  it('StepLocator_AnExitThatNeedsTasksInAFlatConjunction_IsATaskBatch', () => {
    const [count, allComplete] = listAt(tasksComplete().operands, 'operands');
    const definition = withBuildPresence({
      kind: 'all',
      operands: [count, { kind: 'factEquals', field: 'reviews.allPassed', value: true }, allComplete],
    });

    expect(locateStep(definition, 'build')).toStrictEqual({ ok: true, step: { stepId: 'build', kind: 'task-batch' } });
  });

  /** The two task clauses split across nested `all` nodes still require every task, so the step is a task batch. */
  it('StepLocator_AnExitThatSplitsTheTaskClausesAcrossNestedAll_IsATaskBatch', () => {
    const [count, allComplete] = listAt(tasksComplete().operands, 'operands');
    const definition = withBuildPresence({
      kind: 'all',
      operands: [count, { kind: 'all', operands: [{ kind: 'factEquals', field: 'reviews.allPassed', value: true }, allComplete] }],
    });

    expect(locateStep(definition, 'build')).toStrictEqual({ ok: true, step: { stepId: 'build', kind: 'task-batch' } });
  });

  /** One task clause in a flat `all` node and the other under an `any` node do not require every task. */
  it('StepLocator_AFlatConjunctionWithOneTaskClauseUnderAny_IsSingleAgent', () => {
    const [count, allComplete] = listAt(tasksComplete().operands, 'operands');
    const definition = withBuildPresence({
      kind: 'all',
      operands: [count, { kind: 'any', operands: [allComplete, { kind: 'factEquals', field: 'reviews.allPassed', value: true }] }],
    });

    expect(locateStep(definition, 'build')).toStrictEqual({ ok: false, rule: 'single-agent-step', compilable: [] });
  });

  /** A flat `all` node with only one of the two task clauses does not require every task. */
  it('StepLocator_AFlatConjunctionWithOneTaskClause_IsSingleAgent', () => {
    const [, allComplete] = listAt(tasksComplete().operands, 'operands');
    const definition = withBuildPresence({
      kind: 'all',
      operands: [allComplete, { kind: 'factEquals', field: 'reviews.allPassed', value: true }],
    });

    expect(locateStep(definition, 'build')).toStrictEqual({ ok: false, rule: 'single-agent-step', compilable: [] });
  });

  /** An approval whose presence requires every task makes a task batch, as a gate does. */
  it('StepLocator_AnApprovalThatNeedsTasks_IsATaskBatch', () => {
    const definition = withBuildObligation({
      kind: 'approval',
      approvalClass: 'release-approval',
      minimumApprovals: 1,
      presence: { kind: 'all', operands: [tasksComplete()] },
    });

    expect(definition.exarchos.edges['build->verify']?.obligation.kind).toBe('approval');
    expect(locateStep(definition, 'build')).toStrictEqual({ ok: true, step: { stepId: 'build', kind: 'task-batch' } });
  });

  /** A route that reads the task facts selects the edge only. With no obligation on the exit, the step is a single-agent step. */
  it('StepLocator_ARouteThatReadsTasks_IsSingleAgent', () => {
    const document = structuredClone(releaseCheckDefinition());
    const edge = recordAt(edgesOf(document)['build->verify'], 'build->verify');
    edge.route = { kind: 'all', operands: [tasksComplete()] };
    edge.obligation = { kind: 'none' };
    const definition = checked(document);

    expect(definition.exarchos.edges['build->verify']?.route).toStrictEqual({ kind: 'all', operands: [tasksComplete()] });
    expect(locateStep(definition, 'build')).toStrictEqual({ ok: false, rule: 'single-agent-step', compilable: [] });
  });

  /**
   * The clone adds the task-batch step `assemble` after `build`. The kernel order is `build`, `assemble`, and the
   * name order is `assemble`, `build`. The compilable steps follow the kernel order.
   */
  it('StepLocator_TheCompilableSteps_AreInKernelOrder', () => {
    const document = structuredClone(releaseCheckDefinition());
    listAt(document.steps, 'steps').splice(2, 0, {
      kind: 'skill',
      stepId: 'assemble',
      stepName: 'assemble',
      isTerminal: false,
      runtime: 'exarchos',
      stepType: 'IMPLEMENT',
    });
    listAt(document.transitions, 'transitions').push({
      transitionId: 'assemble->verify',
      fromStepId: 'assemble',
      toStepId: 'verify',
      isDefault: false,
    });
    const edges = edgesOf(document);
    edges['assemble->verify'] = structuredClone(edges['build->verify']);
    const definition = checked(document);

    expect(definition.steps.map((step) => step.stepId)).toStrictEqual([
      'scope',
      'build',
      'assemble',
      'verify',
      'completed',
      'cancelled',
    ]);
    expect(compilableSteps(definition)).toStrictEqual(['build', 'assemble']);
    expect(locateStep(definition, 'verify')).toStrictEqual({
      ok: false,
      rule: 'not-an-implement-step',
      compilable: ['build', 'assemble'],
    });
  });

  /** The fixture user definition locates its step `build`, and each other step has its class. */
  it('StepLocator_TheUserFixture_LocatesBuild', () => {
    const definition = checked(releaseCheckDefinition());

    expect(locateStep(definition, 'build')).toStrictEqual({ ok: true, step: { stepId: 'build', kind: 'task-batch' } });
    expect(compilableSteps(definition)).toStrictEqual(['build']);
    expect(definition.steps.map((step) => [step.stepId, classifyStep(definition, step.stepId)])).toStrictEqual([
      ['scope', 'not-an-implement-step'],
      ['build', 'task-batch'],
      ['verify', 'not-an-implement-step'],
      ['completed', 'terminal-step'],
      ['cancelled', 'terminal-step'],
    ]);
  });

  /** The feature task batch reaches the critic `review` by its plain exit, and the critic reaches the boundary `synthesize`. */
  it('StepLocator_FeatureDelegate_HasCriticAndBoundaryStages', () => {
    expect(locateStages(builtInDefinition('feature'), 'delegate')).toStrictEqual([
      { kind: 'task-batch', stepId: 'delegate' },
      { kind: 'critic', stepId: 'review' },
      { kind: 'boundary', stepId: 'synthesize' },
    ]);
  });

  /** The refactor critic `overhaul-review` exits to a document step, so the overhaul batch has no boundary stage. */
  it('StepLocator_RefactorOverhaulDelegate_HasACriticOnly', () => {
    expect(locateStages(builtInDefinition('refactor'), 'overhaul-delegate')).toStrictEqual([
      { kind: 'task-batch', stepId: 'overhaul-delegate' },
      { kind: 'critic', stepId: 'overhaul-review' },
    ]);
  });

  /** The fixture batch `build` exits to the review step `verify`, and `verify` exits to a final step, so it has no boundary stage. */
  it('StepLocator_TheUserFixture_HasACriticOnly', () => {
    const definition = checked(releaseCheckDefinition());
    const edge = definition.exarchos.edges['build->verify'];
    if (edge === undefined) throw new Error('The fixture needs its build exit.');
    const stages = [
      { kind: 'task-batch', stepId: 'build' },
      { kind: 'critic', stepId: 'verify' },
    ];
    expect(locateStages(definition, 'build')).toStrictEqual(stages);
    const withRoute: ExarchosDefinition = {
      ...definition,
      exarchos: { ...definition.exarchos, edges: {
        ...definition.exarchos.edges,
        'build->verify': { ...edge, route: { kind: 'all', operands: [] } },
      } },
    };
    expect(locateStages(withRoute, 'build')).toStrictEqual(stages);
  });
});

/**
 * The stage kind of each built-in step and the compiler 10 stage path of each track.
 * The kind comes from the step type and from the facts that the exits of the step read, never from its id.
 */
describe('the compiler 10 stage path', () => {
  /** The stage kind of each built-in step, written by hand from the five definition files. A step with no kind is in a bootstrap prefix or is blocked or final. */
  it('StageKindOf_EachBuiltInStep_HasItsKind', () => {
    const kinds = Object.fromEntries(BUILT_IN_WORKFLOW_TYPES.map((type) => {
      const definition = builtInDefinition(type);
      return [type, definition.steps.flatMap((step) => {
        const stage = stageKindOf(definition, step.stepId);
        return stage === undefined ? [] : [`${stage.kind}:${step.stepId}${stage.fact === undefined ? '' : `:${stage.fact}`}`];
      })];
    }));
    expect(kinds).toStrictEqual({
      feature: ['task-batch:delegate', 'critic:review', 'boundary:synthesize'],
      debug: ['single-agent:debug-implement', 'verify:debug-validate', 'critic:debug-review', 'single-agent:hotfix-implement',
        'verify:hotfix-validate', 'boundary:synthesize'],
      refactor: ['single-agent:polish-implement', 'verify:polish-validate', 'document:polish-update-docs:validation.docsUpdated',
        'task-batch:overhaul-delegate', 'critic:overhaul-review', 'document:overhaul-update-docs:validation.docsUpdated', 'boundary:synthesize'],
      oneshot: ['single-agent:implementing', 'boundary:synthesize'],
      discovery: ['document:gathering:artifacts.sources', 'document:synthesizing:artifacts.report'],
    });
  });

  /** Each track and synthesis policy gives its own stage path from the first stage to completed. */
  it.each<[BuiltInWorkflowType, string, Record<string, string | boolean>, readonly string[]]>([
    ['feature', 'delegate', {}, ['task-batch:delegate', 'critic:review', 'boundary:synthesize']],
    ['debug', 'debug-implement', { track: 'thorough' }, ['single-agent:debug-implement', 'verify:debug-validate', 'critic:debug-review', 'boundary:synthesize']],
    ['debug', 'hotfix-implement', { track: 'hotfix', 'synthesis.requested': false }, ['single-agent:hotfix-implement', 'verify:hotfix-validate']],
    ['debug', 'hotfix-implement', { track: 'hotfix', 'synthesis.requested': true }, ['single-agent:hotfix-implement', 'verify:hotfix-validate', 'boundary:synthesize']],
    ['refactor', 'polish-implement', { track: 'polish' }, ['single-agent:polish-implement', 'verify:polish-validate', 'document:polish-update-docs']],
    ['refactor', 'overhaul-delegate', { track: 'overhaul' },
      ['task-batch:overhaul-delegate', 'critic:overhaul-review', 'document:overhaul-update-docs', 'boundary:synthesize']],
    ['oneshot', 'implementing', { 'oneshot.synthesisPolicy': 'never' }, ['single-agent:implementing']],
    ['oneshot', 'implementing', { 'oneshot.synthesisPolicy': 'always' }, ['single-agent:implementing', 'boundary:synthesize']],
    ['discovery', 'gathering', {}, ['document:gathering', 'document:synthesizing']],
  ])('LocateWorkflowStages_%s_From_%s_FollowsThePlanFacts', (type, first, facts, expected) => {
    const path = locateWorkflowStages(builtInDefinition(type), first, facts, 1);
    expect(path.ok ? path.stages.map((stage) => `${stage.kind}:${stage.stepId}`) : path.message).toStrictEqual(expected);
  });

  /** A first step that is no stage gives no path, and so does a oneshot with no synthesis policy, because no route admits. */
  it('LocateWorkflowStages_NoStageOrNoAdmittedExit_GivesNoPath', () => {
    expect(locateWorkflowStages(builtInDefinition('debug'), 'triage', {}, 0)).toMatchObject({ ok: false });
    expect(locateWorkflowStages(builtInDefinition('oneshot'), 'implementing', {}, 1)).toMatchObject({ ok: false });
  });

  /** A later step that is no stage ends the path before it, as the compiler 9 locator ends, so a user definition still compiles. */
  it('LocateWorkflowStages_LaterStepThatIsNoStage_EndsThePath', () => {
    const document = structuredClone(releaseCheckDefinition());
    const edges = (document.exarchos as { edges: Record<string, { obligation: { presence: unknown } }> }).edges;
    const verify = edges['verify->completed'];
    if (verify === undefined) throw new Error('The fixture lacks the verify exit');
    verify.obligation.presence = { kind: 'factEquals', field: 'planReview.approved', value: true };
    const build = edges['build->verify'];
    if (build === undefined) throw new Error('The fixture lacks the build exit');
    build.obligation.presence = { kind: 'all', operands: [
      { kind: 'factEquals', field: 'tasks.allComplete', value: true },
      { kind: 'counterCompare', field: 'tasks.count', op: 'gte', value: 2 },
    ] };
    const definition = checked(document);
    expect(stageKindOf(definition, 'verify')).toBeUndefined();
    expect(locateWorkflowStages(definition, 'build', {}, 1)).toMatchObject({ ok: false });
    expect(locateWorkflowStages(definition, 'build', {}, 2)).toStrictEqual({ ok: true, stages: [{ kind: 'task-batch', stepId: 'build' }] });
  });
});
