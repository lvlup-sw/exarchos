import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  getOrCreateMaterializer,
  resetMaterializerCache,
  handleViewWorkflowStatus,
  handleViewTasks,
  handleViewPipeline,
  handleViewDelegationTimeline,
  handleViewSynthesisReadiness,
} from '../../../../src/projections/views/tools.js';
import { EventStore } from '../../../../src/events/store.js';
import {
  mintDispatchContext,
  runWithDispatchContext,
} from '../../../../src/dispatch/dispatch-context.js';
import { TOOL_REGISTRY } from '../../../../src/registry.js';
import { rmrfAsync } from '../../../../tools/test-helpers/temp-dir.js';

describe('Materializer Cache', () => {
  beforeEach(() => {
    resetMaterializerCache();
  });

  it('returns same materializer for same stateDir', () => {
    const mat1 = getOrCreateMaterializer('/tmp/dir-A');
    const mat2 = getOrCreateMaterializer('/tmp/dir-A');
    expect(mat1).toBe(mat2);
  });

  it('creates new materializer when stateDir changes', () => {
    const matA = getOrCreateMaterializer('/tmp/dir-A');
    const matB = getOrCreateMaterializer('/tmp/dir-B');
    expect(matA).not.toBe(matB);
  });
});

describe('View Handlers', () => {
  let tmpDir: string;
  let store: EventStore;

  beforeEach(async () => {
    resetMaterializerCache();
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'exarchos-view-test-'));
    store = new EventStore(tmpDir);
  });

  afterEach(async () => {
    resetMaterializerCache();
    await rmrfAsync(tmpDir);
  });

  describe('handleViewDelegationTimeline', () => {
    it('handleViewDelegationTimeline_WithTeamEvents_ReturnsTimeline', async () => {
      const store = new EventStore(tmpDir);
      await store.append('test-wf', {
        streamId: 'test-wf',
        sequence: 1,
        timestamp: new Date().toISOString(),
        type: 'team.spawned',
        data: {
          teamSize: 2,
          teammateNames: ['w1', 'w2'],
          taskCount: 4,
          dispatchMode: 'parallel',
        },
        schemaVersion: '1.0',
      });
      await store.append('test-wf', {
        streamId: 'test-wf',
        sequence: 2,
        timestamp: new Date().toISOString(),
        type: 'team.task.assigned',
        data: {
          taskId: 'task-1',
          teammateName: 'w1',
          worktreePath: '/tmp/wt-1',
          modules: ['auth'],
        },
        schemaVersion: '1.0',
      });

      const result = await handleViewDelegationTimeline({ workflowId: 'test-wf' }, tmpDir, store);

      expect(result.success).toBe(true);
      const data = result.data as Record<string, unknown>;
      expect(data).toHaveProperty('tasks');
      const tasks = data.tasks as unknown[];
      expect(tasks).toHaveLength(1);
    });

    it('handleViewDelegationTimeline_SurfacesPerTaskTokens', async () => {
      const store = new EventStore(tmpDir);
      await store.append('tok-wf', {
        streamId: 'tok-wf',
        sequence: 1,
        timestamp: new Date().toISOString(),
        type: 'team.task.assigned',
        data: { taskId: 'task-1', teammateName: 'w1', worktreePath: '/tmp/wt-1', modules: [] },
        schemaVersion: '1.0',
      });
      await store.append('tok-wf', {
        streamId: 'tok-wf',
        sequence: 2,
        timestamp: new Date().toISOString(),
        type: 'subagent.tokens_used',
        data: { agentId: 'a1', teammateName: 'w1', taskId: 'task-1', outputTokens: 777 },
        schemaVersion: '1.0',
      });

      const result = await handleViewDelegationTimeline({ workflowId: 'tok-wf' }, tmpDir, store);
      expect(result.success).toBe(true);
      const data = result.data as { tasks: Array<{ taskId: string; outputTokens?: number }> };
      expect(data.tasks.find((t) => t.taskId === 'task-1')?.outputTokens).toBe(777);
    });
  });

  /**
   * `delegation_timeline` must pass the `operationId`, `correlationId` and `causationId` filters to the event query.
   * These tests use a real `EventStore`, because `composite.test.ts` mocks the handlers and cannot observe the filter.
   */
  describe('Wave 5 — ViewActions_GroupA_AcceptCorrelationFilters_ScopeResultsCorrectly', () => {

    it('handleViewDelegationTimeline_WithCorrelationIdFilter_ReturnsOnlyMatchingEvents', async () => {
      const store = new EventStore(tmpDir);
      const streamId = 'timeline-wf';

      await store.append(streamId, {
        streamId,
        sequence: 1,
        timestamp: new Date().toISOString(),
        type: 'team.task.assigned',
        operationId: 'op-X',
        correlationId: 'cor-X',
        data: {
          taskId: 'task-X',
          teammateName: 'worker-X',
          worktreePath: '/tmp/wt-X',
          modules: ['auth'],
        },
        schemaVersion: '1.0',
      });

      await store.append(streamId, {
        streamId,
        sequence: 2,
        timestamp: new Date().toISOString(),
        type: 'team.task.assigned',
        operationId: 'op-Y',
        correlationId: 'cor-Y',
        data: {
          taskId: 'task-Y',
          teammateName: 'worker-Y',
          worktreePath: '/tmp/wt-Y',
          modules: ['billing'],
        },
        schemaVersion: '1.0',
      });

      const result = await handleViewDelegationTimeline(
        { workflowId: streamId, correlationId: 'cor-X' },
        tmpDir,
        store,
      );

      expect(result.success).toBe(true);
      const data = result.data as Record<string, unknown>;
      const tasks = data.tasks as Array<Record<string, unknown>>;
      expect(tasks).toHaveLength(1);
      expect(tasks[0].taskId).toBe('task-X');
    });

    /**
     * A call with no correlation args, inside a dispatch context for `cor-X`, takes `cor-X` as its
     * correlation filter. Only the `cor-X` task shows, and the view scope is `correlation`.
     */
    it('handleViewDelegationTimeline_NoArgsInsideDispatch_DefaultsToCtxCorrelationId', async () => {
      const streamId = 'ctx-timeline-wf';
      await appendAssignedTask(streamId, 1, 'op-X', 'cor-X', 'task-X');
      await appendAssignedTask(streamId, 2, 'op-Y', 'cor-Y', 'task-Y');

      const ctx = mintDispatchContext({ correlationId: 'cor-X' });
      const result = await runWithDispatchContext(ctx, () =>
        handleViewDelegationTimeline({ workflowId: streamId }, tmpDir, store),
      );

      expect(result.success).toBe(true);
      const data = result.data as { tasks: Array<{ taskId: string }>; scope: string; unscopedTotal: number };
      expect(data.tasks.map((t) => t.taskId)).toEqual(['task-X']);
      expect(data.scope).toBe('correlation');
      expect(data.unscopedTotal).toBe(2);
    });

    /**
     * An explicit correlation arg replaces the `correlationId` of the context. The `op-explicit-z`
     * task carries `cor-Z` and shows. The `cor-X` task of the context does not show.
     */
    it('handleViewDelegationTimeline_ExplicitOperationIdInsideDispatch_DoesNotInheritCorrelation', async () => {
      const streamId = 'ctx-explicit-timeline-wf';
      await appendAssignedTask(streamId, 1, 'op-irrelevant', 'cor-X', 'task-X');
      await appendAssignedTask(streamId, 2, 'op-explicit-z', 'cor-Z', 'task-Z');

      const ctx = mintDispatchContext({ correlationId: 'cor-X' });
      const result = await runWithDispatchContext(ctx, () =>
        handleViewDelegationTimeline({ workflowId: streamId, operationId: 'op-explicit-z' }, tmpDir, store),
      );

      expect(result.success).toBe(true);
      const data = result.data as { tasks: Array<{ taskId: string }> };
      expect(data.tasks.map((t) => t.taskId)).toEqual(['task-Z']);
    });
  });

  async function appendAssignedTask(
    streamId: string,
    sequence: number,
    operationId: string,
    correlationId: string,
    taskId: string,
  ): Promise<void> {
    await store.append(streamId, {
      streamId,
      sequence,
      timestamp: new Date().toISOString(),
      type: 'team.task.assigned',
      operationId,
      correlationId,
      data: { taskId, teammateName: `worker-${taskId}`, worktreePath: `/tmp/wt-${taskId}`, modules: [] },
      schemaVersion: '1.0',
    });
  }

  async function writeStateJson(
    dir: string,
    featureId: string,
    overrides: Record<string, unknown>,
  ): Promise<string> {
    const now = new Date().toISOString();
    const base: Record<string, unknown> = {
      version: '1.1',
      featureId,
      workflowType: 'feature',
      createdAt: now,
      updatedAt: now,
      phase: 'delegate',
      artifacts: { design: null, plan: null, pr: null },
      tasks: [],
      worktrees: {},
      reviews: {},
      synthesis: {
        integrationBranch: null,
        mergeOrder: [],
        mergedBranches: [],
        prUrl: null,
        prFeedback: [],
      },
      _version: 1,
      _history: {},
      _checkpoint: {
        timestamp: now,
        phase: 'delegate',
        summary: 'Test state',
        operationsSince: 0,
        fixCycleCount: 0,
        lastActivityTimestamp: now,
        staleAfterMinutes: 120,
      },
      ...overrides,
    };
    const file = path.join(dir, `${featureId}.state.json`);
    await fs.writeFile(file, JSON.stringify(base, null, 2), 'utf-8');
    return file;
  }

  /**
   * The view handlers read `<featureId>.state.json` for facts that the event projection cannot derive.
   * The five `Fix 2` suites cover the review status, the task count, the task list, the blockers for unmeasured checks and the review findings.
   * They write the state file with `writeStateJson` and use a real `EventStore`.
   */
  describe('Fix 2 — synthesis_readiness sources review status from state.json', () => {
    /** The state file marks the `review` dimension as passed, and the stream holds no `gate.executed` event. */
    it('SynthesisReadiness_StateReviewPassed_NoGateExecutedEvents_ReportsReviewPassed', async () => {
      const featureId = 'wf-fix2-reviews';
      await writeStateJson(tmpDir, featureId, {
        reviews: {
          review: { status: 'passed' },
        },
      });

      const result = await handleViewSynthesisReadiness(
        { workflowId: featureId },
        tmpDir,
        store,
      );

      expect(result.success).toBe(true);
      const data = result.data as {
        review: { reviewPassed: boolean };
      };
      expect(data.review.reviewPassed).toBe(true);
    });
  });

  describe('Fix 2 — workflow_status sources tasksTotal from state.json', () => {
    /** The state file declares five tasks, and the stream holds no `task.assigned` event. `tasksTotal` must come from the state file. */
    it('WorkflowStatus_StateTasksLengthFive_OnlyTwoCompletedEvents_ReportsTasksTotalFive', async () => {
      const featureId = 'wf-fix2-tasks-total';
      await writeStateJson(tmpDir, featureId, {
        tasks: [
          { id: 'T1', title: 'Task 1', status: 'pending', blockedBy: [] },
          { id: 'T2', title: 'Task 2', status: 'pending', blockedBy: [] },
          { id: 'T3', title: 'Task 3', status: 'complete', blockedBy: [] },
          { id: 'T4', title: 'Task 4', status: 'complete', blockedBy: [] },
          { id: 'T5', title: 'Task 5', status: 'pending', blockedBy: [] },
        ],
      });

      await store.append(featureId, {
        streamId: featureId,
        sequence: 1,
        timestamp: new Date().toISOString(),
        type: 'task.completed',
        data: { taskId: 'T3' },
        schemaVersion: '1.0',
      });
      await store.append(featureId, {
        streamId: featureId,
        sequence: 2,
        timestamp: new Date().toISOString(),
        type: 'task.completed',
        data: { taskId: 'T4' },
        schemaVersion: '1.0',
      });

      const result = await handleViewWorkflowStatus(
        { workflowId: featureId },
        tmpDir,
        store,
      );

      expect(result.success).toBe(true);
      const data = result.data as { tasksTotal: number };
      expect(data.tasksTotal).toBe(5);
    });
  });

  describe('Fix 2 — view tasks returns full state.tasks list', () => {
    it('ViewTasks_StateTasksDeclaredButFewEvents_ReturnsAllStateEntries', async () => {
      const featureId = 'wf-fix2-tasks-list';
      await writeStateJson(tmpDir, featureId, {
        tasks: [
          { id: 'T1', title: 'Task 1', status: 'pending', blockedBy: [] },
          { id: 'T2', title: 'Task 2', status: 'pending', blockedBy: [] },
          { id: 'T3', title: 'Task 3', status: 'pending', blockedBy: [] },
          { id: 'T4', title: 'Task 4', status: 'pending', blockedBy: [] },
          { id: 'T5', title: 'Task 5', status: 'pending', blockedBy: [] },
        ],
      });

      await store.append(featureId, {
        streamId: featureId,
        sequence: 1,
        timestamp: new Date().toISOString(),
        type: 'task.assigned',
        data: { taskId: 'T1', title: 'Task 1' },
        schemaVersion: '1.0',
      });
      await store.append(featureId, {
        streamId: featureId,
        sequence: 2,
        timestamp: new Date().toISOString(),
        type: 'task.assigned',
        data: { taskId: 'T2', title: 'Task 2' },
        schemaVersion: '1.0',
      });

      const result = await handleViewTasks(
        { workflowId: featureId },
        tmpDir,
        store,
      );

      expect(result.success).toBe(true);
      const tasks = result.data as Array<{ taskId?: string; id?: string }>;
      expect(tasks).toHaveLength(5);
      const ids = tasks.map((t) => (t.taskId ?? t.id) as string).sort();
      expect(ids).toEqual(['T1', 'T2', 'T3', 'T4', 'T5']);
    });
  });

  describe('Fix 2 — synthesis_readiness distinguishes null (not measured) from false (failed)', () => {
    /**
     * With no test result and no typecheck result, the projection holds `null` for both.
     * The blockers must say "not measured", because "not passing" is not true for a check that never ran.
     * The single task is complete in the state file and in the stream, so no task blocker hides the assertion.
     */
    it('SynthesisReadiness_TestsAndTypecheckNeverRan_ReportsNotMeasuredBlockers', async () => {
      const featureId = 'wf-fix2-tests-null';
      await writeStateJson(tmpDir, featureId, {
        tasks: [
          { id: 'T1', title: 'Task 1', status: 'complete', blockedBy: [] },
        ],
        reviews: {
          'spec-review': { status: 'passed' },
          'quality-review': { status: 'passed' },
        },
      });

      await store.append(featureId, {
        streamId: featureId,
        sequence: 1,
        timestamp: new Date().toISOString(),
        type: 'task.assigned',
        data: { taskId: 'T1', title: 'Task 1' },
        schemaVersion: '1.0',
      });
      await store.append(featureId, {
        streamId: featureId,
        sequence: 2,
        timestamp: new Date().toISOString(),
        type: 'task.completed',
        data: { taskId: 'T1' },
        schemaVersion: '1.0',
      });

      const result = await handleViewSynthesisReadiness(
        { workflowId: featureId },
        tmpDir,
        store,
      );

      expect(result.success).toBe(true);
      const data = result.data as { blockers: string[] };
      expect(data.blockers).not.toContain('tests not passing');
      expect(data.blockers).not.toContain('typecheck not passing');
      expect(data.blockers).toContain('tests not measured');
      expect(data.blockers).toContain('typecheck not measured');
    });
  });

});

/** A warm call must query only the events after the high-water mark of the cached view. */
describe('Delta Query (sinceSequence)', () => {
  let tmpDir: string;
  let store: EventStore;

  beforeEach(async () => {
    resetMaterializerCache();
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'exarchos-delta-test-'));
    store = new EventStore(tmpDir);
  });

  afterEach(async () => {
    resetMaterializerCache();
    await rmrfAsync(tmpDir);
  });

  it('handleViewWorkflowStatus_WarmCall_QueriesOnlyDeltaEvents', async () => {
    await store.append('wf-delta', {
      type: 'workflow.started',
      data: { featureId: 'delta-feature', workflowType: 'feature' },
    });
    await store.append('wf-delta', {
      type: 'workflow.transition',
      data: { from: 'started', to: 'delegating', trigger: 'auto', featureId: 'delta-feature' },
    });

    const coldResult = await handleViewWorkflowStatus({ workflowId: 'wf-delta' }, tmpDir, store);
    expect(coldResult.success).toBe(true);

    await store.append('wf-delta', {
      type: 'task.assigned',
      data: { taskId: 't1', title: 'Build login', branch: 'feat/login' },
    });

    const storeQuerySpy = vi.spyOn(store, 'query');

    const warmResult = await handleViewWorkflowStatus({ workflowId: 'wf-delta' }, tmpDir, store);
    expect(warmResult.success).toBe(true);

    expect(storeQuerySpy).toHaveBeenCalledWith(
      'wf-delta',
      expect.objectContaining({ sinceSequence: expect.any(Number) }),
    );
    const callArgs = storeQuerySpy.mock.calls[0];
    expect(callArgs[1]).toHaveProperty('sinceSequence');
    expect((callArgs[1] as { sinceSequence: number }).sinceSequence).toBeGreaterThan(0);

    storeQuerySpy.mockRestore();
  });

  it('handleViewTasks_WarmCall_QueriesOnlyDeltaEvents', async () => {
    await store.append('wf-delta-tasks', {
      type: 'task.assigned',
      data: { taskId: 't1', title: 'Task 1', branch: 'feat/t1' },
    });

    await handleViewTasks({ workflowId: 'wf-delta-tasks' }, tmpDir, store);

    await store.append('wf-delta-tasks', {
      type: 'task.assigned',
      data: { taskId: 't2', title: 'Task 2', branch: 'feat/t2' },
    });

    const storeQuerySpy = vi.spyOn(store, 'query');

    const warmResult = await handleViewTasks({ workflowId: 'wf-delta-tasks' }, tmpDir, store);
    expect(warmResult.success).toBe(true);

    expect(storeQuerySpy).toHaveBeenCalledWith(
      'wf-delta-tasks',
      expect.objectContaining({ sinceSequence: expect.any(Number) }),
    );

    storeQuerySpy.mockRestore();
  });

  it('handleViewPipeline_WarmCall_QueriesOnlyDeltaEvents', async () => {
    await store.append('wf-delta-pipe', {
      type: 'workflow.started',
      data: { featureId: 'pipe-feature', workflowType: 'feature' },
    });

    await handleViewPipeline({}, tmpDir, store);

    await store.append('wf-delta-pipe', {
      type: 'task.assigned',
      data: { taskId: 't1', title: 'Task 1', branch: 'feat/t1' },
    });

    const storeQuerySpy = vi.spyOn(store, 'query');

    const warmResult = await handleViewPipeline({}, tmpDir, store);
    expect(warmResult.success).toBe(true);

    expect(storeQuerySpy).toHaveBeenCalledWith(
      'wf-delta-pipe',
      expect.objectContaining({ sinceSequence: expect.any(Number) }),
    );

    storeQuerySpy.mockRestore();
  });

});

describe('Skip loadFromSnapshot on warm calls', () => {
  let tmpDir: string;
  let store: EventStore;

  beforeEach(async () => {
    resetMaterializerCache();
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'exarchos-snap-test-'));
    store = new EventStore(tmpDir);
  });

  afterEach(async () => {
    resetMaterializerCache();
    await rmrfAsync(tmpDir);
  });

  it('handleViewWorkflowStatus_WarmCall_SkipsSnapshotLoad', async () => {
    await store.append('wf-snap', {
      type: 'workflow.started',
      data: { featureId: 'snap-feature', workflowType: 'feature' },
    });

    await handleViewWorkflowStatus({ workflowId: 'wf-snap' }, tmpDir, store);

    const materializer = getOrCreateMaterializer(tmpDir);
    const loadSpy = vi.spyOn(materializer, 'loadFromSnapshot');

    const warmResult = await handleViewWorkflowStatus({ workflowId: 'wf-snap' }, tmpDir, store);
    expect(warmResult.success).toBe(true);

    expect(loadSpy).not.toHaveBeenCalled();

    loadSpy.mockRestore();
  });

  it('handleViewWorkflowStatus_ColdCall_LoadsSnapshot', async () => {
    await store.append('wf-cold', {
      type: 'workflow.started',
      data: { featureId: 'cold-feature', workflowType: 'feature' },
    });

    const materializer = getOrCreateMaterializer(tmpDir);
    const loadSpy = vi.spyOn(materializer, 'loadFromSnapshot');

    const coldResult = await handleViewWorkflowStatus({ workflowId: 'wf-cold' }, tmpDir, store);
    expect(coldResult.success).toBe(true);

    expect(loadSpy).toHaveBeenCalledWith('wf-cold', expect.any(String));

    loadSpy.mockRestore();
  });
});

/** The view handlers must read through the SQLite backend that the `EventStore` appender owns. These tests spy on that backend. */
describe('Backend Integration (Task 12)', () => {
  let tmpDir: string;
  let store: EventStore;

  beforeEach(async () => {
    resetMaterializerCache();
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'exarchos-backend-test-'));
    store = new EventStore(tmpDir);
  });

  afterEach(async () => {
    resetMaterializerCache();
    await rmrfAsync(tmpDir);
  });

  it('handleViewWorkflowStatus_WithBackend_QueriesSQLite', async () => {
    await store.append('wf-backend', {
      type: 'workflow.started',
      data: { featureId: 'backend-feature', workflowType: 'feature' },
    });
    await store.append('wf-backend', {
      type: 'workflow.transition',
      data: { from: 'started', to: 'delegating', trigger: 'auto', featureId: 'backend-feature' },
    });

    const sqliteBackend = store.getAppender().ensureSqliteBackendSync();
    const querySpy = vi.spyOn(sqliteBackend, 'queryEvents');

    resetMaterializerCache();

    const result = await handleViewWorkflowStatus({ workflowId: 'wf-backend' }, tmpDir, store);

    expect(result.success).toBe(true);
    expect(querySpy).toHaveBeenCalled();
    const queryCallStreamId = querySpy.mock.calls[0][0];
    expect(queryCallStreamId).toBe('wf-backend');

    querySpy.mockRestore();
  });

  it('handleViewPipeline_WithBackend_DiscoverStreamsFromBackend', async () => {
    await store.append('wf-one', {
      type: 'workflow.started',
      data: { featureId: 'feature-one', workflowType: 'feature' },
    });
    await store.append('wf-two', {
      type: 'workflow.started',
      data: { featureId: 'feature-two', workflowType: 'feature' },
    });

    const sqliteBackend = store.getAppender().ensureSqliteBackendSync();
    const listStreamsSpy = vi.spyOn(sqliteBackend, 'listStreams');

    resetMaterializerCache();

    const result = await handleViewPipeline({}, tmpDir, store);

    expect(result.success).toBe(true);
    expect(listStreamsSpy).toHaveBeenCalled();

    const data = result.data as { workflows: unknown[]; total: number };
    expect(data.total).toBe(2);

    listStreamsSpy.mockRestore();
  });

  it('handleViewTasks_WithBackend_QueriesSQLite', async () => {
    await store.append('wf-tasks-backend', {
      type: 'task.assigned',
      data: { taskId: 't1', title: 'Build auth', branch: 'feat/auth' },
    });
    await store.append('wf-tasks-backend', {
      type: 'task.assigned',
      data: { taskId: 't2', title: 'Build UI', branch: 'feat/ui' },
    });

    const sqliteBackend = store.getAppender().ensureSqliteBackendSync();
    const querySpy = vi.spyOn(sqliteBackend, 'queryEvents');

    resetMaterializerCache();

    const result = await handleViewTasks({ workflowId: 'wf-tasks-backend' }, tmpDir, store);

    expect(result.success).toBe(true);
    expect(querySpy).toHaveBeenCalled();
    const queryCallStreamId = querySpy.mock.calls[0][0];
    expect(queryCallStreamId).toBe('wf-tasks-backend');

    const data = result.data as Array<Record<string, unknown>>;
    expect(data).toHaveLength(2);

    querySpy.mockRestore();
  });

  describe('handleViewPipeline infra-stream filter (#1187)', () => {
    /**
     * The reserved infrastructure streams (`exarchos-onboard`, `exarchos-doctor`, `telemetry`) are not feature workflows.
     * The pipeline view must filter them before materialization, so no row with an empty `featureId` appears.
     */
    it('Pipeline_WithInfraStreams_ExcludesPhantomRows', async () => {
      await store.append('feat-real', {
        type: 'workflow.started',
        data: { featureId: 'real-feature', workflowType: 'feature' },
      });
      await store.append('exarchos-onboard', {
        type: 'onboard.executed',
        data: { trigger: 'onboard' },
      });
      await store.append('exarchos-doctor', {
        type: 'diagnostic.executed',
        data: { check: 'mcp-handshake' },
      });
      await store.append('telemetry', {
        type: 'tool.invoked',
        data: { tool: 'exarchos_view', argsBytes: 12 },
      });

      const result = await handleViewPipeline({}, tmpDir, store);

      expect(result.success).toBe(true);
      const data = result.data as { workflows: Array<{ featureId: string }>; total: number };
      expect(data.total).toBe(1);
      expect(data.workflows).toHaveLength(1);
      expect(data.workflows[0]?.featureId).toBe('real-feature');
      expect(data.workflows.every((w) => w.featureId !== '')).toBe(true);
    });
  });
});

