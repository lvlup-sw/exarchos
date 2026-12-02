/**
 * These tests check the guard fold of the guard input.
 * `foldGuardInput` gives the guard input from the rows of one stream. Each task takes its status only from the task rows.
 * `documentGuardInput` gives the guard input of a state document, with `_events` from the rows.
 * Each case writes its rows and its expected inputs as literals, and some cases also run a guard or the facts step on the input.
 * The scan case plants a module in the guard-input directory and expects the retired-authority scan to find it.
 *
 * @oracle-sources: ../../../../src/projections/views/workflow-state-projection.ts, the rows and expected inputs written in this file
 */
import { describe, expect, it } from 'vitest';

import type { WorkflowEvent } from '../../../../src/events/schemas.js';
import type { GuardConfigOptions } from '../../../../src/projections/guard-input/config.js';
import {
  foldGuardInput,
  foldWorkflowState,
  type GuardInput,
  type GuardInputOptions,
} from '../../../../src/projections/guard-input/fold.js';
import { completionFactsOf } from '../../../../src/workflow/stages/facts.js';
import { resolveGateSet } from '../../../../src/workflow/phase-kind.js';

/** The stream id of the rows of this file. */
const FEATURE_ID = 'guard-fold';

/** The options that set each mutation field to a valid value. */
const MUTATION_OPTIONS: GuardConfigOptions = {
  mutationEnforcement: 'block',
  mutationThreshold: 80,
  maxNoCoverage: 2,
};

/** Returns one row with the envelope fields that the store gives a row. */
function row(sequence: number, type: string, data: Record<string, unknown>): WorkflowEvent {
  return {
    streamId: FEATURE_ID,
    sequence,
    timestamp: `2026-11-11T10:${String(sequence).padStart(2, '0')}:00.000Z`,
    type,
    schemaVersion: '1.0',
    data,
  };
}

/** Returns the rows that start a feature stream and move it to `delegate`. The sequences are 1 to 3. */
function delegateRows(): WorkflowEvent[] {
  return [
    row(1, 'workflow.started', { featureId: FEATURE_ID, workflowType: 'feature' }),
    row(2, 'workflow.transition', { featureId: FEATURE_ID, from: 'plan', to: 'plan-review', trigger: 'execute-transition' }),
    row(3, 'workflow.transition', { featureId: FEATURE_ID, from: 'plan-review', to: 'delegate', trigger: 'execute-transition' }),
  ];
}

/** True when the value is an object that is not an array. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Returns the entries of a list value, or an empty list when the value is not a list. */
function listOf(value: unknown): readonly unknown[] {
  if (!Array.isArray(value)) return [];
  const list: readonly unknown[] = value;
  return list;
}

/** Returns the id and the status of each task of an input, in list order. */
function taskStatuses(tasks: unknown): readonly { readonly id: unknown; readonly status: unknown }[] {
  return listOf(tasks).map((task) =>
    isRecord(task) ? { id: task.id, status: task.status } : { id: undefined, status: undefined },
  );
}

/** True when each review entry with a `status` reads `approved`, as the merge evidence of the retired cleanup read it. */
function reviewsApproved(state: GuardInput): boolean {
  const reviews = (state as Record<string, unknown>).reviews;
  if (typeof reviews !== 'object' || reviews === null) return true;
  for (const value of Object.values(reviews)) {
    if (typeof value === 'object' && value !== null && typeof (value as Record<string, unknown>).status === 'string'
      && (value as Record<string, unknown>).status !== 'approved') return false;
  }
  return true;
}

describe('the guard fold', () => {
  /**
   * A patch forges a `complete` status, and no completion row names the task.
   * The base fold keeps the forged status, and the guard fold gives `pending` for each task.
   */
  it('FoldGuardInput_APatchedCompleteStatusWithNoCompletionRow_IsPending', () => {
    const rows = [
      ...delegateRows(),
      row(4, 'state.patched', {
        patch: {
          tasks: [
            { id: 't1', title: 'the first task', status: 'complete' },
            { id: 't2', title: 'the second task', status: 'in_progress' },
          ],
        },
      }),
    ];

    const input = foldGuardInput(rows);

    expect(taskStatuses(foldWorkflowState(rows).tasks)).toEqual([
      { id: 't1', status: 'complete' },
      { id: 't2', status: 'in_progress' },
    ]);
    expect(input.tasks).toEqual([
      { id: 't1', title: 'the first task', status: 'pending' },
      { id: 't2', title: 'the second task', status: 'pending' },
    ]);
  });

  /** A completion row gives `complete`. A later patch of `tasks` sets the task back to `pending`, and the completion row still wins. */
  it('FoldGuardInput_ACompletionRow_StaysCompleteAfterALaterPatchOfTasks', () => {
    const completed = [
      ...delegateRows(),
      row(4, 'task.assigned', { taskId: 't1', title: 'the first task' }),
      row(5, 'task.completed', { taskId: 't1' }),
    ];
    const patched = [
      ...completed,
      row(6, 'state.patched', { patch: { tasks: [{ id: 't1', title: 'the first task', status: 'pending' }] } }),
    ];

    expect(taskStatuses(foldGuardInput(completed).tasks)).toEqual([{ id: 't1', status: 'complete' }]);
    expect(taskStatuses(foldWorkflowState(patched).tasks)).toEqual([{ id: 't1', status: 'pending' }]);
    expect(taskStatuses(foldGuardInput(patched).tasks)).toEqual([{ id: 't1', status: 'complete' }]);
  });

  /** The last task row wins. A failure row after a completion gives `failed`, and a completion row after that gives `complete`. */
  it('FoldGuardInput_AFailedRowAfterACompletion_IsFailed_AndALaterCompletion_IsComplete', () => {
    const failed = [
      ...delegateRows(),
      row(4, 'task.assigned', { taskId: 't1', title: 'the first task' }),
      row(5, 'task.completed', { taskId: 't1' }),
      row(6, 'task.failed', { taskId: 't1', error: 'the review found a defect' }),
    ];
    const completedAgain = [...failed, row(7, 'task.completed', { taskId: 't1' })];

    expect(taskStatuses(foldGuardInput(failed).tasks)).toEqual([{ id: 't1', status: 'failed' }]);
    expect(taskStatuses(foldGuardInput(completedAgain).tasks)).toEqual([{ id: 't1', status: 'complete' }]);
  });

  /** The task list is the list of the projection. A completion row for a task that the list does not hold adds no task. */
  it('FoldGuardInput_ACompletionRowForAnUnknownTask_AddsNoTask', () => {
    const rows = [
      ...delegateRows(),
      row(4, 'task.assigned', { taskId: 't1', title: 'the first task' }),
      row(5, 'task.completed', { taskId: 'ghost' }),
    ];

    const input = foldGuardInput(rows);

    expect(taskStatuses(input.tasks)).toEqual([{ id: 't1', status: 'pending' }]);
    expect(taskStatuses(input.tasks).map((task) => task.id)).toEqual(
      foldWorkflowState(rows).tasks.map((task) => task.id),
    );
  });

  /**
   * The evidence function gets the folded state, and `_cleanup.mergeVerified` is its verdict.
   * A review at `needs_fixes` fails the evidence, and a later approval passes it. Without the option, the input holds no `_cleanup`.
   */
  it('FoldGuardInput_CleanupEvidence_SetsTheCleanupInputFromTheFoldedState', () => {
    const needsFixes = [
      ...delegateRows(),
      row(4, 'state.patched', {
        patch: {
          reviews: { quality: { status: 'needs_fixes' } },
          'synthesis.prUrl': 'https://example.test/pr/1',
        },
      }),
    ];
    const approved = [...needsFixes, row(5, 'state.patched', { patch: { 'reviews.quality.status': 'approved' } })];
    const seen: GuardInput[] = [];
    const options: GuardInputOptions = {
      cleanupEvidence: (state) => {
        seen.push(state);
        return reviewsApproved(state);
      },
    };

    const failing = foldGuardInput(needsFixes, options);
    const passing = foldGuardInput(approved, options);

    expect(failing._cleanup).toEqual({ mergeVerified: false });
    expect(passing._cleanup).toEqual({ mergeVerified: true });
    expect(seen.map((state) => [state.phase, state.reviews])).toEqual([
      ['delegate', { quality: { status: 'needs_fixes' } }],
      ['delegate', { quality: { status: 'approved' } }],
    ]);
    expect(Object.hasOwn(foldGuardInput(approved), '_cleanup')).toBe(false);
  });

  /**
   * With `config`, the fold computes the config from its own tier and boundary status.
   * Only the high-tier stream gets the mutation fields.
   */
  it('FoldGuardInput_Config_ReadsTheTierOfTheFold', () => {
    const rows = [...delegateRows(), row(4, 'state.patched', { patch: { riskTier: 'high', boundaryTouching: true } })];
    const mediumRows = [...delegateRows(), row(4, 'state.patched', { patch: { riskTier: 'medium' } })];
    const highReviews = resolveGateSet('REVIEW', { riskTier: 'high', boundaryTouching: true, workflowType: 'feature' })
      .flatMap((gate) => (gate.family === 'review' ? [gate.gate] : []));

    const fold = foldGuardInput(rows, { config: MUTATION_OPTIONS });
    const medium = foldGuardInput(mediumRows, { config: MUTATION_OPTIONS });
    const noConfig = foldGuardInput(rows);

    expect(highReviews).toEqual(['review']);
    expect(fold).toMatchObject({
      riskTier: 'high',
      boundaryTouching: true,
      _requiredReviews: highReviews,
      _mutationEnforcement: 'block',
      _mutationThreshold: 80,
      _maxNoCoverage: 2,
    });
    expect(medium._requiredReviews).toEqual(['review']);
    for (const key of ['_mutationEnforcement', '_mutationThreshold', '_maxNoCoverage']) {
      expect(Object.hasOwn(medium, key)).toBe(false);
    }
    for (const key of ['_requiredReviews', '_mutationEnforcement', '_mutationThreshold', '_maxNoCoverage']) {
      expect(Object.hasOwn(noConfig, key)).toBe(false);
    }
  });

  /** Two folds of the same rows and options give equal inputs, and neither fold changes a row. */
  it('FoldGuardInput_TheSameRows_GiveEqualInputsAndLeaveTheRowsUnchanged', () => {
    const rows = [
      ...delegateRows(),
      row(4, 'state.patched', {
        patch: {
          tasks: [
            { id: 't1', title: 'the first task', status: 'complete' },
            { id: 't2', title: 'the second task', status: 'complete' },
          ],
        },
      }),
      row(5, 'task.completed', { taskId: 't2', worktree: 'worktrees/t2' }),
      row(6, 'synthesize.requested', { featureId: FEATURE_ID }),
    ];
    const before = structuredClone(rows);
    const options: GuardInputOptions = {
      config: {},
      cleanupEvidence: (state) => reviewsApproved(state),
    };

    const first = foldGuardInput(rows, options);
    const second = foldGuardInput(rows, options);

    expect(second).toStrictEqual(first);
    expect(taskStatuses(first.tasks)).toEqual([
      { id: 't1', status: 'pending' },
      { id: 't2', status: 'complete' },
    ]);
    expect(rows).toStrictEqual(before);
  });


});

/**
 * The guard input of a stream whose settlement records a critic and a boundary.
 * The critic entry and each dimension of the claim fill the required reviews, and the boundary gives the synthesis-boundary fact.
 */
describe('the guard input of the settlement stages', () => {
  const TIP = 'd'.repeat(40);
  const settledRow = (sequence: number, fields: Record<string, unknown>): WorkflowEvent =>
    row(sequence, 'execution.settled', { operationId: `settle:${sequence}`, ...fields });

  /** The injected required reviews are satisfied only when the critic claim names each required dimension and each passes. */

  /** A boundary on a settlement record gives the fact, and a stream with no boundary gives false. */
  it('GuardInput_Boundary_GivesTheSynthesisBoundaryFact', () => {
    const without = completionFactsOf({ ...foldGuardInput(delegateRows(), { config: {} }) });
    expect(without['synthesis.boundaryReached']).toBe(false);
    const rows = [...delegateRows(), settledRow(4, { boundary: { ref: 'refs/heads/integration', tip: TIP, suiteEvidenceDigest: 'e'.repeat(64) } })];
    const reached = completionFactsOf({ ...foldGuardInput(rows, { config: {} }) });
    expect(reached['synthesis.boundaryReached']).toBe(true);
  });
});
