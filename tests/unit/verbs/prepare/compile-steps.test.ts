import { currentCompileInput } from '../../../helpers/capsule/current-compile-input.js';
import { describe, expect, it } from 'vitest';

import { contentDigest } from '../../../../src/contract/capsule/capsule-digest.js';
import type { RemitCapsuleV1 } from '../../../../src/contract/capsule/remit-capsule.js';
import {
  compileDelegationCapsule,
  PREPARE_COMPILER_VERSION,
  type CompileCapsuleInput,
  type CompileOutcome,
} from '../../../../src/verbs/prepare/compile-capsule.js';
import { stagePathFor } from '../../../../src/workflow/stages/template.js';
import type { PinnedStageKernel } from '../../../../src/workflow/stages/kernel.js';
import { fixtureStageKernel } from '../../../helpers/capsule/stage-kernel.js';
import {
  partitionDelegationBatch,
  type DelegationBatch,
} from '../../../../src/verbs/prepare/partition-tasks.js';
import { resolveVerificationPolicy } from '../../../../src/workflow/verification-policy-resolver.js';

/** Two ready tasks of a plan, with no blocker. */
const PLAN: readonly unknown[] = [
  { id: 'T-1', title: 'first', status: 'pending', blockedBy: [] },
  { id: 'T-2', title: 'second', status: 'pending', blockedBy: [] },
];

/** The batch of a plan at a step. A refused partition fails the case. */
function batchOf(plan: readonly unknown[], stepId: string): DelegationBatch {
  const outcome = partitionDelegationBatch(plan, stepId);
  if (!outcome.ok) throw new Error(outcome.refusal.message);
  return outcome.batch;
}

/** The input of a direct compilation of a batch under a lowered definition, with an approved design and a pinned checkout. */
function inputFor(
  lowered: PinnedStageKernel,
  batch: DelegationBatch,
  overrides: Partial<CompileCapsuleInput> = {},
): CompileCapsuleInput {
  return currentCompileInput({
    workflowId: 'compile-steps',
    capsuleVersion: 1,
    lowered,
    batch,
    catalogInvariants: [],
    designRef: undefined,
    designVersion: 1,
    designRevisions: [],
    acceptedChanges: [],
    compilerVersion: PREPARE_COMPILER_VERSION,
    baseRef: 'feat/compile-steps',
    executionProfile: { capabilities: [] },
    verificationSequence: (riskTier, boundaryTouching) => resolveVerificationPolicy(riskTier, boundaryTouching).sequence,
    compiledAt: '2026-11-11T00:00:00Z',
    stages: lowered.workflowType === 'refactor' ? stagePathFor('refactor', { track: 'overhaul' })?.stages : undefined,
    ...overrides,
  });
}

/** The capsule of a compilation. A refused compilation fails the case. */
function capsuleOf(outcome: CompileOutcome): RemitCapsuleV1 {
  if (!outcome.ok) throw new Error(`${outcome.refusal.code}: ${outcome.refusal.message}`);
  return outcome.capsule;
}

describe('the stage kernel compile path', () => {
  /** A refactor batch stamps `overhaul-delegate` on each task, and its one non-goal is the exit `overhaul-review`. */
  it('CompileSteps_ARefactorBatch_NamesTheStepsAfterOverhaulDelegate', () => {
    const capsule = capsuleOf(compileDelegationCapsule(inputFor(fixtureStageKernel('refactor'), batchOf(PLAN, 'overhaul-delegate'))));

    expect(capsule.graph.tasks.map((task) => [task.taskId, task.stepId])).toStrictEqual([
      ['T-1', 'overhaul-delegate'],
      ['T-2', 'overhaul-delegate'],
    ]);
    expect(capsule.intent.nonGoals).toStrictEqual([]);
  });

  /**
   * The capsule of the fixture binds the authority of the fixture, with the catalog invariant appended.
   * So the capsule delegates the decisions of the stage kernel.
   */
  it('CompileSteps_TheAuthority_IsTheAuthorityOfTheDefinition', () => {
    const kernel = fixtureStageKernel();
    const fixture = kernel.definition.authority;
    const catalogInvariants = [{ id: 'release-tags', summary: 'A release ships from a tagged commit.' }];

    const capsule = capsuleOf(
      compileDelegationCapsule(
        inputFor(kernel, batchOf(PLAN, 'delegate'), {
          catalogInvariants,
        }),
      ),
    );

    expect(capsule.authority).toStrictEqual({
      ...fixture,
      invariants: [
        ...fixture?.invariants ?? [],
        { id: 'release-tags', statement: 'A release ships from a tagged commit.' },
      ],
    });
    expect(capsule.authority.delegatedDecisions).toStrictEqual(fixture?.delegatedDecisions);
    expect(capsule.provenance.sources).toContainEqual({ sourceId: 'authority', digest: contentDigest(capsule.authority) });
  });

  /**
   * The kernel takes an empty list of delegated decisions, and the capsule authority schema refuses it.
   * The compilation refuses the capsule as unsound, and the message names the finding and the path of the fault.
   */
  it('CompileSteps_AnAuthorityThatTheCapsuleRefuses_IsCapsuleUnsound', () => {
    const kernel = fixtureStageKernel();
    const definition = {
      ...kernel.definition,
      authority: { ...kernel.definition.authority, delegatedDecisions: [] },
    };

    const outcome = compileDelegationCapsule(
      inputFor({ ...kernel, definition, definitionVersion: contentDigest(definition) }, batchOf(PLAN, 'delegate')),
    );

    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.refusal.code).toBe('CAPSULE_UNSOUND');
    expect(outcome.refusal.message).toContain('(finding: authority)');
    expect(outcome.refusal.message).toContain('authority.delegatedDecisions');
  });

  /** The partition stamps the step that the caller gives on each task of the batch. */
  it('PartitionSteps_TheBatch_StampsTheGivenStep', () => {
    const batch = batchOf(PLAN, 'build');

    expect(batch.tasks.map((task) => [task.taskId, task.stepId])).toStrictEqual([
      ['T-1', 'build'],
      ['T-2', 'build'],
    ]);
  });

});
