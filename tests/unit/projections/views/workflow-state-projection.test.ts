import { describe, it, expect } from 'vitest';
import type { WorkflowEvent } from '../../../../src/events/schemas.js';
import {
  workflowStateProjection,
  WORKFLOW_STATE_VIEW,
} from '../../../../src/projections/views/workflow-state-projection.js';

let seq = 0;

function makeEvent(
  type: WorkflowEvent['type'],
  data?: Record<string, unknown>,
  overrides?: Partial<WorkflowEvent>,
): WorkflowEvent {
  seq += 1;
  return {
    streamId: 'test-stream',
    sequence: seq,
    timestamp: new Date().toISOString(),
    type,
    schemaVersion: '1.0',
    data: data ?? {},
    ...overrides,
  } as WorkflowEvent;
}

describe('WORKFLOW_STATE_VIEW', () => {
  it('should export the view name constant', () => {
    expect(WORKFLOW_STATE_VIEW).toBe('workflow-state');
  });
});

describe('WorkflowStateProjection init', () => {
  describe('Init_NoEvents_ReturnsMinimalSkeleton', () => {
    it('should return a valid skeleton with empty arrays and objects', () => {
      const state = workflowStateProjection.init();

      expect(state.version).toBe('1.1');
      expect(state.featureId).toBe('');
      expect(state.workflowType).toBe('feature');
      expect(state.phase).toBe('plan');
      expect(state.createdAt).toBe('');
      expect(state.updatedAt).toBe('');
      expect(state.artifacts).toEqual({ design: null, plan: null, pr: null });
      expect(state.tasks).toEqual([]);
      expect(state.worktrees).toEqual({});
      expect(state.reviews).toEqual({});
      expect(state.integration).toBeNull();
      expect(state.synthesis).toEqual({
        integrationBranch: null,
        mergeOrder: [],
        mergedBranches: [],
        prUrl: null,
        prFeedback: [],
      });
      expect(state._events).toEqual([]);
      expect(state._version).toBe(1);
      expect(state._history).toEqual({});
      expect(state._checkpoint).toEqual({
        timestamp: '',
        phase: '',
        summary: '',
        operationsSince: 0,
        fixCycleCount: 0,
        lastActivityTimestamp: '',
        staleAfterMinutes: 120,
      });
    });
  });
});

describe('WorkflowStateProjection workflow lifecycle', () => {
  describe('Apply_WorkflowStarted_SetsFeatureIdAndPhase', () => {
    it('should set featureId, workflowType, phase, createdAt, updatedAt from workflow.started', () => {
      const state = workflowStateProjection.init();
      const ts = '2026-02-19T10:00:00.000Z';

      const event = makeEvent(
        'workflow.started',
        { featureId: 'my-feature', workflowType: 'feature' },
        { timestamp: ts },
      );
      const next = workflowStateProjection.apply(state, event);

      expect(next.featureId).toBe('my-feature');
      expect(next.workflowType).toBe('feature');
      expect(next.phase).toBe('plan');
      expect(next.createdAt).toBe(ts);
      expect(next.updatedAt).toBe(ts);
    });

    /**
     * `reconcileFromEvents` replays from sequence 0 when a state has no `_eventSequence`. Thus
     * `workflow.started` can fold onto a stamped view, and that fold must keep `createdAt`.
     * `updatedAt` still moves.
     */
    it('should preserve an existing createdAt when workflow.started is re-folded (reconcile idempotency)', () => {
      const created = '2026-02-19T10:00:00.000Z';
      const later = '2026-03-01T12:00:00.000Z';
      const start = workflowStateProjection.apply(
        workflowStateProjection.init(),
        makeEvent('workflow.started', { featureId: 'f', workflowType: 'feature' }, { timestamp: created }),
      );
      expect(start.createdAt).toBe(created);

      const refolded = workflowStateProjection.apply(
        start,
        makeEvent('workflow.started', { featureId: 'f', workflowType: 'feature' }, { timestamp: later }),
      );

      expect(refolded.createdAt).toBe(created);
      expect(refolded.updatedAt).toBe(later);
    });

    it('should set phase to triage for debug workflows', () => {
      const state = workflowStateProjection.init();
      const event = makeEvent('workflow.started', {
        featureId: 'bug-hunt',
        workflowType: 'debug',
      });
      const next = workflowStateProjection.apply(state, event);

      expect(next.workflowType).toBe('debug');
      expect(next.phase).toBe('triage');
    });

    it('should set phase to explore for refactor workflows', () => {
      const state = workflowStateProjection.init();
      const event = makeEvent('workflow.started', {
        featureId: 'cleanup',
        workflowType: 'refactor',
      });
      const next = workflowStateProjection.apply(state, event);

      expect(next.workflowType).toBe('refactor');
      expect(next.phase).toBe('explore');
    });
  });

  describe('Apply_WorkflowTransition_UpdatesPhase', () => {
    it('should update phase to event.data.to and updatedAt', () => {
      const state = workflowStateProjection.init();
      const ts = '2026-02-19T11:00:00.000Z';

      const event = makeEvent(
        'workflow.transition',
        { from: 'ideate', to: 'plan', trigger: 'next', featureId: 'f1' },
        { timestamp: ts },
      );
      const next = workflowStateProjection.apply(state, event);

      expect(next.phase).toBe('plan');
      expect(next.updatedAt).toBe(ts);
    });

    it('should merge historyUpdates into _history when present', () => {
      const state = workflowStateProjection.init();

      const event = makeEvent('workflow.transition', {
        from: 'ideate',
        to: 'plan',
        trigger: 'next',
        featureId: 'f1',
        historyUpdates: { ideate: 'completed design doc' },
      });
      const next = workflowStateProjection.apply(state, event);

      expect(next._history).toEqual({ ideate: 'completed design doc' });
    });
  });

});

describe('WorkflowStateProjection retired feature phases', () => {
  it('Apply_FeatureTransitionToMergePending_PreservesRecordedPhase', () => {
    let view = workflowStateProjection.init();
    view = workflowStateProjection.apply(view, makeEvent('workflow.started', { featureId: 'f', workflowType: 'feature' }));
    view = workflowStateProjection.apply(view, makeEvent('workflow.transition', { from: 'plan-review', to: 'delegate' }));
    view = workflowStateProjection.apply(view, makeEvent('workflow.transition', { from: 'delegate', to: 'merge-pending' }));

    expect(view.phase).toBe('merge-pending');
  });

  it('Apply_OtherTypeTransitionToMergePending_KeepsThePhase', () => {
    let view = workflowStateProjection.init();
    view = workflowStateProjection.apply(view, makeEvent('workflow.started', { featureId: 'r', workflowType: 'release-check' }));
    view = workflowStateProjection.apply(view, makeEvent('workflow.transition', { from: 'build', to: 'merge-pending' }));

    expect(view.phase).toBe('merge-pending');
  });
});

describe('WorkflowStateProjection task events', () => {
  describe('Apply_TaskAssigned_PushesToTasksArray', () => {
    it('should add a new task with pending status', () => {
      const state = workflowStateProjection.init();
      const event = makeEvent('task.assigned', {
        taskId: 'task-1',
        title: 'Implement feature',
        branch: 'feat/task-1',
        worktree: '/tmp/wt-1',
      });
      const next = workflowStateProjection.apply(state, event);

      expect(next.tasks).toHaveLength(1);
      expect(next.tasks[0]).toEqual({
        id: 'task-1',
        title: 'Implement feature',
        status: 'pending',
        branch: 'feat/task-1',
        worktreePath: '/tmp/wt-1',
      });
    });
  });

  describe('Apply_TaskAssigned_DuplicateId_UpdatesExisting', () => {
    it('should update the existing task instead of duplicating', () => {
      let state = workflowStateProjection.init();

      state = workflowStateProjection.apply(
        state,
        makeEvent('task.assigned', {
          taskId: 'task-1',
          title: 'Original title',
          branch: 'feat/old',
        }),
      );

      state = workflowStateProjection.apply(
        state,
        makeEvent('task.assigned', {
          taskId: 'task-1',
          title: 'Updated title',
          branch: 'feat/new',
          worktree: '/tmp/wt-new',
        }),
      );

      expect(state.tasks).toHaveLength(1);
      expect(state.tasks[0].title).toBe('Updated title');
      expect(state.tasks[0].branch).toBe('feat/new');
      expect(state.tasks[0].worktreePath).toBe('/tmp/wt-new');
    });
  });

  describe('Apply_TaskCompleted_UpdatesStatusAndCompletedAt', () => {
    it('should set status to complete and record completedAt', () => {
      let state = workflowStateProjection.init();
      state = workflowStateProjection.apply(
        state,
        makeEvent('task.assigned', { taskId: 'task-1', title: 'T1' }),
      );

      const ts = '2026-02-19T14:00:00.000Z';
      state = workflowStateProjection.apply(
        state,
        makeEvent(
          'task.completed',
          { taskId: 'task-1' },
          { timestamp: ts },
        ),
      );

      expect(state.tasks[0].status).toBe('complete');
      expect(state.tasks[0].completedAt).toBe(ts);
    });
  });

  describe('Apply_TaskCompleted_UnknownTaskId_NoOp', () => {
    it('should return state unchanged when taskId is not found', () => {
      const state = workflowStateProjection.init();
      const event = makeEvent('task.completed', { taskId: 'nonexistent' });
      const next = workflowStateProjection.apply(state, event);

      expect(next).toEqual(state);
    });
  });

  describe('Apply_TaskFailed_UpdatesStatus', () => {
    it('should set status to failed', () => {
      let state = workflowStateProjection.init();
      state = workflowStateProjection.apply(
        state,
        makeEvent('task.assigned', { taskId: 'task-1', title: 'T1' }),
      );

      state = workflowStateProjection.apply(
        state,
        makeEvent('task.failed', { taskId: 'task-1', error: 'build failed' }),
      );

      expect(state.tasks[0].status).toBe('failed');
    });
  });
});

describe('WorkflowStateProjection state.patched', () => {
  describe('Apply_StatePatched_DeepMergesIntoState', () => {
    it('should patch top-level fields into state', () => {
      const state = workflowStateProjection.init();
      const event = makeEvent('state.patched', {
        patch: { integration: { passed: true } },
      });
      const next = workflowStateProjection.apply(state, event);

      expect(next.integration).toEqual({ passed: true });
    });
  });

  describe('Apply_StatePatched_NestedObjects_MergesRecursively', () => {
    it('should recursively merge nested objects', () => {
      let state = workflowStateProjection.init();

      state = workflowStateProjection.apply(
        state,
        makeEvent('state.patched', {
          patch: { synthesis: { integrationBranch: 'main', mergeOrder: ['a', 'b'] } },
        }),
      );

      state = workflowStateProjection.apply(
        state,
        makeEvent('state.patched', {
          patch: { synthesis: { prUrl: 'https://github.com/pr/1' } },
        }),
      );

      expect(state.synthesis.integrationBranch).toBe('main');
      expect(state.synthesis.mergeOrder).toEqual(['a', 'b']);
      expect(state.synthesis.prUrl).toBe('https://github.com/pr/1');
    });
  });

  describe('Apply_StatePatched_ArrayFields_ReplacesArray', () => {
    it('should replace arrays instead of merging them', () => {
      let state = workflowStateProjection.init();

      state = workflowStateProjection.apply(
        state,
        makeEvent('state.patched', {
          patch: { synthesis: { mergeOrder: ['a', 'b'] } },
        }),
      );
      state = workflowStateProjection.apply(
        state,
        makeEvent('state.patched', {
          patch: { synthesis: { mergeOrder: ['x', 'y', 'z'] } },
        }),
      );

      expect(state.synthesis.mergeOrder).toEqual(['x', 'y', 'z']);
    });
  });

  describe('Apply_StatePatched_NullPatch_NoOp', () => {
    it('should return state unchanged when patch is null', () => {
      const state = workflowStateProjection.init();
      const event = makeEvent('state.patched', { patch: null });
      const next = workflowStateProjection.apply(state, event);

      expect(next).toEqual(state);
    });

    it('should return state unchanged when patch is undefined', () => {
      const state = workflowStateProjection.init();
      const event = makeEvent('state.patched', {});
      const next = workflowStateProjection.apply(state, event);

      expect(next).toEqual(state);
    });

    it('should return state unchanged when data is missing', () => {
      const state = workflowStateProjection.init();
      const event = makeEvent('state.patched', undefined);
      const next = workflowStateProjection.apply(state, event);

      expect(next).toEqual(state);
    });

    /**
     * An empty patch must return the same reference, not only an equal value.
     * `reconcileFromEvents` counts a new reference as a change.
     */
    it('should return the SAME reference for an empty patch (no-op identity)', () => {
      const state = workflowStateProjection.init();
      const event = makeEvent('state.patched', { patch: {} });
      const next = workflowStateProjection.apply(state, event);

      expect(next).toBe(state);
    });
  });

  describe('Apply_StatePatched_ArrayIndexPath_MergesInPlace', () => {
    /**
     * `tasks[0].nativeTaskId` is an array-index patch. The fold must change that one element as
     * the file write does, and keep the other task.
     */
    it('should apply an array-index dot-path patch in place without clobbering sibling tasks', () => {
      let state = workflowStateProjection.init();

      state = workflowStateProjection.apply(
        state,
        makeEvent('task.assigned', { taskId: 'task-1', title: 'First', branch: 'feat/1', worktree: '/tmp/wt-1' }),
      );
      state = workflowStateProjection.apply(
        state,
        makeEvent('task.assigned', { taskId: 'task-2', title: 'Second' }),
      );

      state = workflowStateProjection.apply(
        state,
        makeEvent('state.patched', { patch: { 'tasks[0].nativeTaskId': 'nt-1' } }),
      );

      expect(state.tasks).toHaveLength(2);
      expect(state.tasks[0]).toMatchObject({
        id: 'task-1',
        title: 'First',
        status: 'pending',
        nativeTaskId: 'nt-1',
      });
      expect(state.tasks[1]).toMatchObject({ id: 'task-2', title: 'Second', status: 'pending' });
    });

    it('should update an existing field at an array index in place', () => {
      let state = workflowStateProjection.init();
      state = workflowStateProjection.apply(
        state,
        makeEvent('task.assigned', { taskId: 'task-1', title: 'First' }),
      );
      state = workflowStateProjection.apply(
        state,
        makeEvent('task.assigned', { taskId: 'task-2', title: 'Second' }),
      );

      state = workflowStateProjection.apply(
        state,
        makeEvent('state.patched', { patch: { 'tasks[1].status': 'complete' } }),
      );

      expect(state.tasks).toHaveLength(2);
      expect(state.tasks[0]).toMatchObject({ id: 'task-1', status: 'pending' });
      expect(state.tasks[1]).toMatchObject({ id: 'task-2', status: 'complete' });
    });
  });
});

describe('WorkflowStateProjection passthrough events', () => {
  describe('Apply_UnknownEventType_ReturnsStateUnchanged', () => {
    it('should return state unchanged for unrecognized event types', () => {
      const state = workflowStateProjection.init();
      const event = makeEvent('some.unknown.event' as WorkflowEvent['type'], {
        anything: true,
      });
      const next = workflowStateProjection.apply(state, event);

      expect(next).toEqual(state);
    });
  });

  describe('Apply_ObservabilityOnly_ReturnsStateUnchanged', () => {
    it('keeps state unchanged for retained observability events', () => {
      const state = workflowStateProjection.init();
      const events = [
        makeEvent('diagnostic.executed'),
        makeEvent('eval.run.completed'),
        makeEvent('gate.executed', { gateName: 'typecheck', layer: 'L1', passed: true }),
      ];

      for (const event of events) expect(workflowStateProjection.apply(state, event)).toBe(state);
    });
  });
});

describe('WorkflowStateProjection mutation-adequacy dimension (DR-2a)', () => {
  type Dim = {
    status?: string;
    passed?: boolean;
    mutationScore?: number;
    skipped?: boolean;
    degraded?: boolean;
    noCoverage?: number;
  };
  const dimOf = (s: ReturnType<typeof workflowStateProjection.init>): Dim | undefined =>
    (s.reviews as Record<string, Dim>)['mutation-adequacy'];

  it('foldsMutationGateExecutedIntoReviewsDimension', () => {
    const state = workflowStateProjection.init();
    const next = workflowStateProjection.apply(
      state,
      makeEvent('gate.executed', {
        gateName: 'mutation-adequacy',
        layer: 'review',
        passed: true,
        details: { mutationScore: 0.82, threshold: 0.4 },
      }),
    );
    const dim = dimOf(next);
    expect(dim).toBeDefined();
    expect(dim!.status).toBe('pass');
    expect(dim!.passed).toBe(true);
    expect(dim!.mutationScore).toBe(0.82);
    expect(dim!.skipped ?? false).toBe(false);
  });

  /**
   * A run with no toolchain emits a passing gate with `skipped`. The dimension records `pass` and
   * `skipped`, with no `degraded` marker.
   */
  it('foldsSkipPassWhenNoToolchain', () => {
    const state = workflowStateProjection.init();
    const next = workflowStateProjection.apply(
      state,
      makeEvent('gate.executed', {
        gateName: 'mutation-adequacy',
        layer: 'review',
        passed: true,
        details: { skipped: true, reason: 'no runner', mutationScore: 0 },
      }),
    );
    expect(dimOf(next)!.status).toBe('pass');
    expect(dimOf(next)!.skipped).toBe(true);
    expect(dimOf(next)!.degraded ?? false).toBe(false);
  });

  /**
   * A runner that fails with a toolchain present emits `skipped` and `degraded`. The fold must
   * keep `degraded`, so `allReviewsPassed` can fail the dimension under block enforcement.
   * `skipped` alone does not tell a broken runner from a missing toolchain.
   */
  it('foldsDegradedMarkerFromDegradePath_RVC_R1', () => {
    const state = workflowStateProjection.init();
    const next = workflowStateProjection.apply(
      state,
      makeEvent('gate.executed', {
        gateName: 'mutation-adequacy',
        layer: 'review',
        passed: true,
        details: { skipped: true, degraded: true, reason: 'stryker exited 1', mutationScore: 0 },
      }),
    );
    expect(dimOf(next)!.status).toBe('pass');
    expect(dimOf(next)!.skipped).toBe(true);
    expect(dimOf(next)!.degraded).toBe(true);
  });

  /** The dimension status is always `pass`. The raw gate result stays in `passed`. */
  it('advisoryPassEvenWhenScoreBelowThreshold', () => {
    const state = workflowStateProjection.init();
    const next = workflowStateProjection.apply(
      state,
      makeEvent('gate.executed', {
        gateName: 'mutation-adequacy',
        layer: 'review',
        passed: false,
        details: { mutationScore: 0.1, threshold: 0.4 },
      }),
    );
    expect(dimOf(next)!.status).toBe('pass');
    expect(dimOf(next)!.passed).toBe(false);
    expect(dimOf(next)!.mutationScore).toBe(0.1);
  });

  it('nonMutationGateExecutedIsNoOp', () => {
    const state = workflowStateProjection.init();
    const next = workflowStateProjection.apply(
      state,
      makeEvent('gate.executed', { gateName: 'static-analysis', layer: 'delegate', passed: true }),
    );
    expect(next).toEqual(state);
  });

  /**
   * The fold keeps `noCoverage` from the event details, because `allReviewsPassed` reads it from
   * the dimension under block enforcement. The fold copies `mutationScore` as the event gives it.
   */
  it('Fold_MutationEventWithNoCoverage_CarriesField', () => {
    const state = workflowStateProjection.init();
    const next = workflowStateProjection.apply(
      state,
      makeEvent('gate.executed', {
        gateName: 'mutation-adequacy',
        layer: 'review',
        passed: false,
        details: { mutationScore: 1.0, noCoverage: 3, threshold: 0.4 },
      }),
    );
    const dim = dimOf(next)!;
    expect(dim.status).toBe('pass');
    expect(dim.mutationScore).toBe(1.0);
    expect(dim.noCoverage).toBe(3);
  });

  /** An old event with no `noCoverage` in its details must fold to a dimension with no `noCoverage` key. */
  it('Fold_LegacyMutationEventWithoutNoCoverage_FoldsIdentically', () => {
    const legacyEvent = makeEvent('gate.executed', {
      gateName: 'mutation-adequacy',
      layer: 'review',
      passed: true,
      details: { mutationScore: 0.82, threshold: 0.4 },
    });
    const dim = dimOf(workflowStateProjection.apply(workflowStateProjection.init(), legacyEvent))!;
    expect(dim).toEqual({
      status: 'pass',
      gateName: 'mutation-adequacy',
      passed: true,
      mutationScore: 0.82,
    });
    expect('noCoverage' in dim).toBe(false);
  });
});

describe('WorkflowStateProjection round-trip', () => {
  describe('RoundTrip_FullEventSequence_ProducesCompleteState', () => {
    it('should produce a complete state from a realistic event sequence', () => {
      let state = workflowStateProjection.init();

      state = workflowStateProjection.apply(
        state,
        makeEvent(
          'workflow.started',
          { featureId: 'round-trip', workflowType: 'feature' },
          { timestamp: '2026-02-19T10:00:00.000Z' },
        ),
      );
      expect(state.featureId).toBe('round-trip');
      expect(state.phase).toBe('plan');

      state = workflowStateProjection.apply(
        state,
        makeEvent('state.patched', {
          patch: { artifacts: { design: 'docs/design.md', plan: 'docs/plan.md', pr: null } },
        }),
      );
      expect(state.artifacts.design).toBe('docs/design.md');

      state = workflowStateProjection.apply(
        state,
        makeEvent(
          'workflow.transition',
          { from: 'ideate', to: 'plan', trigger: 'next', featureId: 'round-trip' },
          { timestamp: '2026-02-19T10:05:00.000Z' },
        ),
      );
      expect(state.phase).toBe('plan');

      state = workflowStateProjection.apply(
        state,
        makeEvent('task.assigned', { taskId: 't1', title: 'Task 1', branch: 'feat/t1' }),
      );
      state = workflowStateProjection.apply(
        state,
        makeEvent('task.assigned', { taskId: 't2', title: 'Task 2', branch: 'feat/t2' }),
      );
      state = workflowStateProjection.apply(
        state,
        makeEvent('task.assigned', { taskId: 't3', title: 'Task 3', branch: 'feat/t3' }),
      );
      expect(state.tasks).toHaveLength(3);

      state = workflowStateProjection.apply(
        state,
        makeEvent(
          'task.completed',
          { taskId: 't1' },
          { timestamp: '2026-02-19T11:00:00.000Z' },
        ),
      );
      state = workflowStateProjection.apply(
        state,
        makeEvent(
          'task.completed',
          { taskId: 't2' },
          { timestamp: '2026-02-19T11:05:00.000Z' },
        ),
      );

      state = workflowStateProjection.apply(
        state,
        makeEvent('task.failed', { taskId: 't3', error: 'test failure' }),
      );

      const t1 = state.tasks.find((t) => t.id === 't1');
      const t2 = state.tasks.find((t) => t.id === 't2');
      const t3 = state.tasks.find((t) => t.id === 't3');
      expect(t1?.status).toBe('complete');
      expect(t1?.completedAt).toBe('2026-02-19T11:00:00.000Z');
      expect(t2?.status).toBe('complete');
      expect(t3?.status).toBe('failed');

      state = workflowStateProjection.apply(
        state,
        makeEvent('state.patched', {
          patch: {
            synthesis: {
              integrationBranch: 'main',
              mergeOrder: ['feat/t1', 'feat/t2'],
              mergedBranches: ['feat/t1', 'feat/t2'],
              prUrl: 'https://github.com/pr/99',
            },
          },
        }),
      );
      expect(state.synthesis.integrationBranch).toBe('main');
      expect(state.synthesis.prUrl).toBe('https://github.com/pr/99');

      state = workflowStateProjection.apply(
        state,
        makeEvent(
          'workflow.transition',
          { from: 'plan', to: 'completed', trigger: 'finish', featureId: 'round-trip' },
          { timestamp: '2026-02-19T12:00:00.000Z' },
        ),
      );
      expect(state.phase).toBe('completed');
      expect(state.updatedAt).toBe('2026-02-19T12:00:00.000Z');

      expect(state.featureId).toBe('round-trip');
      expect(state.workflowType).toBe('feature');
      expect(state.tasks).toHaveLength(3);
      expect(state.artifacts.design).toBe('docs/design.md');
      expect(state.artifacts.plan).toBe('docs/plan.md');
    });
  });
});

describe('WorkflowStateProjection immutability', () => {
  it('should not mutate the input state', () => {
    const original = workflowStateProjection.init();
    const frozen = JSON.parse(JSON.stringify(original));

    workflowStateProjection.apply(
      original,
      makeEvent('workflow.started', { featureId: 'immut-test', workflowType: 'feature' }),
    );

    expect(original).toEqual(frozen);
  });

  it('should not mutate the tasks array', () => {
    let state = workflowStateProjection.init();
    state = workflowStateProjection.apply(
      state,
      makeEvent('task.assigned', { taskId: 't1', title: 'T1' }),
    );

    const tasksBefore = state.tasks;

    workflowStateProjection.apply(
      state,
      makeEvent('task.assigned', { taskId: 't2', title: 'T2' }),
    );

    expect(tasksBefore).toHaveLength(1);
  });
});

describe('WorkflowStateProjection phase.entered / phase.exited', () => {
  const enteredData = {
    phase: 'implement',
    kind: 'IMPLEMENT',
    resolver: 'verification-ladder',
    resolvedGates: [
      { family: 'ladder', gate: 'check_static_analysis' },
      { family: 'ladder', gate: 'check_test_adequacy' },
    ],
    policySource: 'builtin',
    mode: 'enforce',
    posture: 'task-isolated',
  } as const;

  const fold = (evts: WorkflowEvent[]) =>
    evts.reduce(
      (v, e) => workflowStateProjection.apply(v, e),
      workflowStateProjection.init(),
    );

  /**
   * The fold keeps the frozen obligation from `phase.entered`. A second fold of the same log gives
   * the same obligation, because the fold reads `kind` from the event and not from the phase name.
   */
  it('workflowStateProjection_PhaseEnteredExited_FoldedAndReplayStable', () => {
    const events: WorkflowEvent[] = [
      makeEvent('workflow.started', { featureId: 'f1', workflowType: 'feature' }),
      makeEvent('workflow.transition', { to: 'implement' }),
      makeEvent('phase.entered', { ...enteredData }),
    ];

    const afterEntered = fold(events);
    expect(afterEntered.phaseObligation).toEqual({
      phase: 'implement',
      kind: 'IMPLEMENT',
      resolver: 'verification-ladder',
      resolvedGates: enteredData.resolvedGates,
      policySource: 'builtin',
      mode: 'enforce',
      posture: 'task-isolated',
      enteredAt: expect.any(String),
      exited: false,
      allRequiredGatesPassed: null,
    });

    const replayed = fold(events);
    expect(replayed.phaseObligation).toEqual(afterEntered.phaseObligation);
  });

  /** `phase.exited` records the gate status only. The frozen resolver and gate set do not change. */
  it('workflowStateProjection_PhaseExited_RecordsAggregateStatus_FreezeUntouched', () => {
    const afterEntered = fold([
      makeEvent('workflow.started', { featureId: 'f1', workflowType: 'feature' }),
      makeEvent('phase.entered', { ...enteredData }),
    ]);

    const afterExited = workflowStateProjection.apply(
      afterEntered,
      makeEvent('phase.exited', { phase: 'implement', allRequiredGatesPassed: true }),
    );

    expect(afterExited.phaseObligation?.exited).toBe(true);
    expect(afterExited.phaseObligation?.allRequiredGatesPassed).toBe(true);
    expect(afterExited.phaseObligation?.resolver).toBe('verification-ladder');
    expect(afterExited.phaseObligation?.resolvedGates).toEqual(enteredData.resolvedGates);
  });

  it('workflowStateProjection_GatherPhaseEntered_FreezesEmptyObligation', () => {
    const afterEntered = fold([
      makeEvent('workflow.started', { featureId: 'f1', workflowType: 'feature' }),
      makeEvent('phase.entered', {
        phase: 'gather',
        kind: 'GATHER',
        resolver: null,
        resolvedGates: [],
        policySource: 'builtin',
        mode: 'enforce',
        posture: 'read-only',
      }),
    ]);
    expect(afterEntered.phaseObligation?.kind).toBe('GATHER');
    expect(afterEntered.phaseObligation?.resolver).toBeNull();
    expect(afterEntered.phaseObligation?.resolvedGates).toEqual([]);
    expect(afterEntered.phaseObligation?.posture).toBe('read-only');
  });

  /**
   * The fold keeps the `designDepth` of the PLAN `phase.entered`, and a replay gives the same value.
   * A later `phase.entered` with no `designDepth` does not clear it. A workflow with no PLAN depth
   * leaves it undefined, and readers then use `standard`.
   */
  it('DesignDepth_ProjectionRoundTrip_RecoversFrozenValue', () => {
    const planEntered = {
      phase: 'plan',
      kind: 'PLAN',
      resolver: 'plan-structure',
      resolvedGates: [{ family: 'plan', gate: 'check_task_decomposition' }],
      policySource: 'builtin',
      mode: 'enforce',
      posture: 'read-only',
      designDepth: 'deep',
    } as const;
    const events: WorkflowEvent[] = [
      makeEvent('workflow.started', { featureId: 'f1', workflowType: 'feature' }),
      makeEvent('phase.entered', { ...planEntered }),
    ];

    expect(fold(events).designDepth).toBe('deep');
    expect(fold(events).designDepth).toBe('deep');

    const afterNonPlan = workflowStateProjection.apply(
      fold(events),
      makeEvent('phase.entered', {
        phase: 'implement',
        kind: 'IMPLEMENT',
        resolver: 'verification-ladder',
        resolvedGates: [],
        policySource: 'builtin',
        mode: 'enforce',
        posture: 'task-isolated',
      }),
    );
    expect(afterNonPlan.designDepth).toBe('deep');

    const noPlan = fold([
      makeEvent('workflow.started', { featureId: 'f2', workflowType: 'feature' }),
    ]);
    expect(noPlan.designDepth).toBeUndefined();
  });
});

describe('the settlement stage fold', () => {
  const TIP = 'a'.repeat(40);
  const settled = (fields: Record<string, unknown>): WorkflowEvent => makeEvent('execution.settled', { operationId: 'settle:x', ...fields });
  const fold = (events: readonly WorkflowEvent[]) => events.reduce(
    (state, event) => workflowStateProjection.apply(state, event), workflowStateProjection.init());

  /** An APPROVED critic passes its step and each passing dimension, and a failing dimension fails. */
  it('SettledCritic_Approved_SetsTheReviewEntries', () => {
    const view = fold([makeEvent('workflow.started', { featureId: 'f', workflowType: 'feature' }),
      settled({ critic: { stepId: 'review', verdict: 'APPROVED', tip: TIP, dimensions: { spec: true, quality: false } } })]);
    expect(view.reviews).toMatchObject({
      review: { status: 'passed', verdict: 'APPROVED', tip: TIP, source: 'settle' },
      spec: { status: 'passed' },
      quality: { status: 'failed' },
    });
  });

  /** NEEDS_FIXES fails the step, and a later APPROVED record passes it again. */
  it('SettledCritic_NeedsFixesThenApproved_EndsPassed', () => {
    const failed = fold([makeEvent('workflow.started', { featureId: 'f', workflowType: 'feature' }),
      settled({ critic: { stepId: 'review', verdict: 'NEEDS_FIXES', tip: TIP } })]);
    expect(failed.reviews).toMatchObject({ review: { status: 'failed' } });
    const passed = fold([makeEvent('workflow.started', { featureId: 'f', workflowType: 'feature' }),
      settled({ critic: { stepId: 'review', verdict: 'NEEDS_FIXES', tip: TIP, dimensions: { spec: true } } }),
      settled({ critic: { stepId: 'review', verdict: 'APPROVED', tip: 'b'.repeat(40) } })]);
    expect(passed.reviews).toMatchObject({ review: { status: 'passed', tip: 'b'.repeat(40) } });
    expect(passed.reviews).not.toHaveProperty('spec');
  });

  /** A boundary sets the fact. A record with neither field leaves the view unchanged. */
  it('SettledBoundary_SetsTheFactAndARecordWithoutStagesChangesNothing', () => {
    const started = fold([makeEvent('workflow.started', { featureId: 'f', workflowType: 'feature' })]);
    expect(workflowStateProjection.apply(started, settled({ outcome: 'settled' }))).toBe(started);
    const view = workflowStateProjection.apply(started,
      settled({ boundary: { ref: 'refs/heads/integration', tip: TIP, suiteEvidenceDigest: 'c'.repeat(64) } }));
    expect(view.synthesis.boundaryReached).toBe(true);
    expect(started.synthesis.boundaryReached).toBeUndefined();
  });

  /** A patch cannot write the boundary fact, and a patch of the whole synthesis object cannot remove it. */
  it('StatePatched_CannotWriteOrRemoveTheBoundaryFact', () => {
    const started = fold([makeEvent('workflow.started', { featureId: 'f', workflowType: 'feature' })]);
    const forged = fold([makeEvent('workflow.started', { featureId: 'f', workflowType: 'feature' }),
      makeEvent('state.patched', { patch: { 'synthesis.boundaryReached': true } }),
      makeEvent('state.patched', { patch: { synthesis: { ...started.synthesis, boundaryReached: true } } })]);
    expect(forged.synthesis.boundaryReached).toBeUndefined();
    const reached = fold([makeEvent('workflow.started', { featureId: 'f', workflowType: 'feature' }),
      settled({ boundary: { ref: 'refs/heads/integration', tip: TIP, suiteEvidenceDigest: 'c'.repeat(64) } }),
      makeEvent('state.patched', { patch: { synthesis: { ...started.synthesis, prUrl: 'https://example.test/pr/1' } } })]);
    expect(reached.synthesis.boundaryReached).toBe(true);
    expect(reached.synthesis.prUrl).toBe('https://example.test/pr/1');
    for (const synthesis of [null, []]) {
      const patched = workflowStateProjection.apply(reached, makeEvent('state.patched', { patch: { synthesis } }));
      expect(patched.synthesis).toEqual(reached.synthesis);
    }
  });

  /** A later settlement without a boundary removes the old fact even when it has no critic. */
  it('SettledCritic_WithNoBoundaryAfterABoundary_RemovesTheFact', () => {
    const boundary = settled({ critic: { stepId: 'review', verdict: 'APPROVED', tip: TIP },
      boundary: { ref: 'refs/heads/integration', tip: TIP, suiteEvidenceDigest: 'c'.repeat(64) } });
    const started = makeEvent('workflow.started', { featureId: 'f', workflowType: 'feature' });
    const unjudged = fold([started, boundary, settled({ outcome: 'corrective-capsule' })]);
    expect(unjudged.synthesis).not.toHaveProperty('boundaryReached');
    const later = fold([started, boundary, settled({ critic: { stepId: 'review', verdict: 'NEEDS_FIXES', tip: 'b'.repeat(40) } })]);
    expect(later.synthesis).not.toHaveProperty('boundaryReached');
    expect(later.reviews).toMatchObject({ review: { status: 'failed' } });
  });
});

/**
 * The judged stages of a compiler 10 settlement record. A single-agent stage and a verify stage set their facts.
 * A document stage sets its pinned fact from the claimed paths.
 */
describe('the judged stage fold', () => {
  const TIP = 'a'.repeat(40);
  const started = makeEvent('workflow.started', { featureId: 'f', workflowType: 'refactor' });
  const fold = (events: readonly WorkflowEvent[]) => events.reduce(
    (state, event) => workflowStateProjection.apply(state, event), workflowStateProjection.init());

  /** The single-agent, verify and document stages of one record set implementation.complete, validation.testsPass and validation.docsUpdated. */
  it('JudgedStages_SingleAgentVerifyAndDocs_SetTheirFacts', () => {
    const view = fold([started, makeEvent('execution.settled', { operationId: 'settle:x', judgedStages: [
      { kind: 'single-agent', stepId: 'polish-implement', taskId: 'tidy' },
      { kind: 'verify', stepId: 'polish-validate', tip: TIP, suiteEvidenceDigest: 'c'.repeat(64) },
      { kind: 'document', stepId: 'polish-update-docs', fact: 'validation.docsUpdated', head: TIP, paths: ['docs/notes.md'] },
    ] })]);
    expect(view).toMatchObject({ implementation: { complete: true }, validation: { testsPass: true, docsUpdated: true } });
    const unrelated = workflowStateProjection.apply(view, makeEvent('task.failed', { taskId: 'other' }));
    expect(unrelated.implementation).toEqual({ complete: true });
    const failed = workflowStateProjection.apply(unrelated, makeEvent('task.failed', { taskId: 'tidy' }));
    expect(failed.implementation).toEqual({ complete: false });
  });

  /** A sources document sets the path list, and a report document sets its first path. A malformed entry changes nothing. */
  it('JudgedStages_DiscoveryDocuments_SetTheSourcesAndTheReport', () => {
    const view = fold([started, makeEvent('execution.settled', { operationId: 'settle:x', judgedStages: [
      { kind: 'document', stepId: 'gathering', fact: 'artifacts.sources', head: TIP, paths: ['a.md', 'b.md'] },
      { kind: 'document', stepId: 'synthesizing', fact: 'artifacts.report', head: TIP, paths: ['report.md'] },
      { kind: 'document', stepId: 'broken', fact: 'artifacts.report', head: TIP },
    ] })]);
    expect(view.artifacts).toMatchObject({ sources: ['a.md', 'b.md'], report: 'report.md' });
  });
});
