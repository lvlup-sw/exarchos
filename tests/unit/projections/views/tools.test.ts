/**
 * Tests for the view contract on the inventory views and the analytic views.
 *
 * Each view is compact by default, and `detail: true` restores the full rows. A list-shaped view
 * returns `page` metadata. A scoped view reports `scope` and `unscopedTotal`, so a caller can see
 * that rows are hidden. Each default response stays under the effective token budget of its action.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  resetMaterializerCache,
  handleViewDelegationTimeline,
  handleViewWorkflowStatus,
  handleViewTasks,
  handleViewDelegationReadiness,
  handleViewSynthesisReadiness,
  handleViewShepherdStatus,
} from '../../../../src/projections/views/tools.js';
import { EventStore } from '../../../../src/events/store.js';
import { TOOL_REGISTRY, resolveEconomyBudget } from '../../../../src/registry.js';
import { estimateOutputTokens, DEFAULT_VIEW_ITEM_CAP } from '../../../../src/dispatch/core/economy.js';
import { rmrfAsync } from '../../../../tools/test-helpers/temp-dir.js';

/** The effective response budget of a view action, which the dispatch core enforces. */
function effectiveBudget(action: string): number {
  const viewTool = TOOL_REGISTRY.find((t) => t.name === 'exarchos_view')!;
  const descriptor = viewTool.actions.find((a) => a.name === action)!;
  return resolveEconomyBudget(descriptor);
}

async function seedAssignedTask(
  store: EventStore,
  streamId: string,
  taskId: string,
  teammateName: string,
  correlationId?: string,
): Promise<void> {
  await store.append(streamId, {
    type: 'team.task.assigned',
    ...(correlationId ? { correlationId, operationId: `op-${correlationId}` } : {}),
    data: {
      taskId,
      teammateName,
      worktreePath: `/tmp/wt-${taskId}`,
      modules: ['auth'],
    },
  });
}

/** The inventory views: `delegation_timeline`, `workflow_status` and `tasks`. */
describe('DR-8 inventory view contract (Task 013)', () => {
  let tmpDir: string;
  let store: EventStore;

  beforeEach(async () => {
    resetMaterializerCache();
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'exarchos-views-contract-'));
    store = new EventStore(tmpDir);
  });

  afterEach(async () => {
    resetMaterializerCache();
    await rmrfAsync(tmpDir);
  });

  /**
   * The compact rows omit the `assignedAt` and `completedAt` timestamps, and `detail: true`
   * restores them. An explicit `limit` narrows the window and sets `page.hasMore`.
   */
  it('viewsContract_ListShaped_ReturnPageMetadataAndHonorDetail', async () => {
    const streamId = 'contract-list';
    await seedAssignedTask(store, streamId, 'task-1', 'w1');
    await seedAssignedTask(store, streamId, 'task-2', 'w2');
    await seedAssignedTask(store, streamId, 'task-3', 'w3');

    const compact = await handleViewDelegationTimeline({ workflowId: streamId }, tmpDir, store);
    expect(compact.success).toBe(true);
    const compactData = compact.data as {
      page: { total: number; offset: number; limit: number; hasMore: boolean };
      tasks: Array<Record<string, unknown>>;
    };
    expect(compactData.page).toEqual({
      total: 3,
      offset: 0,
      limit: DEFAULT_VIEW_ITEM_CAP,
      hasMore: false,
    });
    expect(compactData.tasks).toHaveLength(3);
    for (const row of compactData.tasks) {
      expect(row).toHaveProperty('taskId');
      expect(row).not.toHaveProperty('assignedAt');
      expect(row).not.toHaveProperty('completedAt');
    }

    const detailed = await handleViewDelegationTimeline(
      { workflowId: streamId, detail: true },
      tmpDir,
      store,
    );
    const detailedData = detailed.data as { tasks: Array<Record<string, unknown>> };
    for (const row of detailedData.tasks) {
      expect(row).toHaveProperty('assignedAt');
      expect(row).toHaveProperty('completedAt');
    }

    const paged = await handleViewDelegationTimeline(
      { workflowId: streamId, limit: 1, offset: 0 },
      tmpDir,
      store,
    );
    const pagedData = paged.data as {
      page: { total: number; limit: number; hasMore: boolean };
      tasks: unknown[];
    };
    expect(pagedData.tasks).toHaveLength(1);
    expect(pagedData.page).toMatchObject({ total: 3, limit: 1, hasMore: true });
  });

  /**
   * The stream holds 120 tasks, more than `DEFAULT_VIEW_ITEM_CAP`. The compact rows and the
   * default cap must keep the response under the effective budget.
   */
  it('viewsContract_MigratedView_StaysUnderEffectiveBudget', async () => {
    const streamId = 'contract-budget';
    for (let i = 0; i < 120; i++) {
      await seedAssignedTask(store, streamId, `t${i}`, 'w');
    }

    const result = await handleViewDelegationTimeline({ workflowId: streamId }, tmpDir, store);
    expect(result.success).toBe(true);

    const budget = effectiveBudget('delegation_timeline');
    const data = result.data as { tasks: unknown[] };
    expect(data.tasks.length).toBe(DEFAULT_VIEW_ITEM_CAP);
    expect(estimateOutputTokens(result.data)).toBeLessThanOrEqual(budget);
  });

  /**
   * The correlation filter is the scope of this view. One of the two tasks is in scope, but
   * `unscopedTotal` still reports both, and a `next_actions` entry points to the hidden row.
   * A call with no filter reports the scope `all`.
   */
  it('viewsContract_ScopedView_ReportsUnscopedTotal', async () => {
    const streamId = 'contract-scope';
    await seedAssignedTask(store, streamId, 'task-X', 'wx', 'cor-X');
    await seedAssignedTask(store, streamId, 'task-Y', 'wy', 'cor-Y');

    const result = await handleViewDelegationTimeline(
      { workflowId: streamId, correlationId: 'cor-X' },
      tmpDir,
      store,
    );
    expect(result.success).toBe(true);
    const data = result.data as {
      scope: string;
      unscopedTotal: number;
      page: { total: number };
      tasks: Array<{ taskId: string }>;
    };

    expect(data.tasks).toHaveLength(1);
    expect(data.tasks[0].taskId).toBe('task-X');
    expect(data.scope).toBe('correlation');
    expect(data.page.total).toBe(1);
    expect(data.unscopedTotal).toBe(2);

    expect(result.next_actions?.some((a) => a.verb === 'delegation_timeline')).toBe(true);

    const unscoped = await handleViewDelegationTimeline({ workflowId: streamId }, tmpDir, store);
    const unscopedData = unscoped.data as { scope: string; unscopedTotal: number };
    expect(unscopedData.scope).toBe('all');
    expect(unscopedData.unscopedTotal).toBe(2);
  });

  /** The compact response keeps the public fields and omits the internal `_taskStore`. */
  it('viewsContract_WorkflowStatus_CompactStripsInternalTaskStore', async () => {
    const streamId = 'contract-status';
    await store.append(streamId, {
      type: 'workflow.started',
      data: { featureId: 'status-feature', workflowType: 'feature' },
    });
    await store.append(streamId, {
      type: 'task.assigned',
      data: { taskId: 't1', title: 'Build' },
    });

    const compact = await handleViewWorkflowStatus({ workflowId: streamId }, tmpDir, store);
    expect(compact.success).toBe(true);
    const compactData = compact.data as Record<string, unknown>;
    expect(compactData.featureId).toBe('status-feature');
    expect(compactData).not.toHaveProperty('_taskStore');

    const detailed = await handleViewWorkflowStatus(
      { workflowId: streamId, detail: true },
      tmpDir,
      store,
    );
    expect((detailed.data as Record<string, unknown>)).toHaveProperty('_taskStore');
  });

  /**
   * `data` stays a bare array, so `page`, `scope` and `unscopedTotal` go on `_meta`. The compact
   * rows drop `artifacts` and `duration`, and `detail: true` restores them. A status filter gives
   * the scope `filtered`, and `unscopedTotal` still reports both tasks.
   */
  it('viewsContract_Tasks_FilterScope_ReportsUnscopedTotalOnMeta', async () => {
    const streamId = 'contract-tasks';
    await store.append(streamId, {
      type: 'task.assigned',
      data: { taskId: 't1', title: 'Task 1', branch: 'feat/t1' },
    });
    await store.append(streamId, {
      type: 'task.assigned',
      data: { taskId: 't2', title: 'Task 2', branch: 'feat/t2' },
    });
    await store.append(streamId, {
      type: 'task.completed',
      data: { taskId: 't1', artifacts: ['a.ts'], duration: 30 },
    });

    const all = await handleViewTasks({ workflowId: streamId }, tmpDir, store);
    expect(all.success).toBe(true);
    expect(Array.isArray(all.data)).toBe(true);
    const allMeta = all._meta as {
      page: { total: number; offset: number; limit: number; hasMore: boolean };
      scope: string;
      unscopedTotal: number;
    };
    expect(allMeta.page).toEqual({
      total: 2,
      offset: 0,
      limit: DEFAULT_VIEW_ITEM_CAP,
      hasMore: false,
    });
    expect(allMeta.scope).toBe('all');
    expect(allMeta.unscopedTotal).toBe(2);
    const completed = (all.data as Array<Record<string, unknown>>).find((t) => t.taskId === 't1')!;
    expect(completed).not.toHaveProperty('artifacts');
    expect(completed).not.toHaveProperty('duration');

    const filtered = await handleViewTasks(
      { workflowId: streamId, filter: { status: 'completed' } },
      tmpDir,
      store,
    );
    const filteredMeta = filtered._meta as {
      page: { total: number };
      scope: string;
      unscopedTotal: number;
    };
    expect((filtered.data as unknown[]).length).toBe(1);
    expect(filteredMeta.scope).toBe('filtered');
    expect(filteredMeta.page.total).toBe(1);
    expect(filteredMeta.unscopedTotal).toBe(2);

    const detailed = await handleViewTasks(
      { workflowId: streamId, detail: true },
      tmpDir,
      store,
    );
    const detailedCompleted = (detailed.data as Array<Record<string, unknown>>).find(
      (t) => t.taskId === 't1',
    )!;
    expect(detailedCompleted).toHaveProperty('artifacts');
  });
});

interface Page {
  total: number;
  offset: number;
  limit: number;
  hasMore: boolean;
}

function asRecord(data: unknown): Record<string, unknown> {
  return data as Record<string, unknown>;
}

/** The readiness and shepherd views: `delegation_readiness`, `synthesis_readiness` and `shepherd_status`. */
describe('DR-8 analytic view contract (Task 024)', () => {
  let tmpDir: string;
  let store: EventStore;

  beforeEach(async () => {
    resetMaterializerCache();
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'exarchos-views-analytic-'));
    store = new EventStore(tmpDir);
  });

  afterEach(async () => {
    resetMaterializerCache();
    await rmrfAsync(tmpDir);
  });

  it('viewsContract_DelegationReadiness_StaysUnderEffectiveBudget_StripsTaskIdListsByDefault', async () => {
    const streamId = 'dr';
    await store.append(streamId, {
      type: 'team.task.assigned',
      data: { taskId: 'task-1', teammateName: 'w1', worktreePath: '/tmp/wt-1', modules: ['auth'] },
    });

    const compact = await handleViewDelegationReadiness({ workflowId: streamId }, tmpDir, store);
    const detail = await handleViewDelegationReadiness({ workflowId: streamId, detail: true }, tmpDir, store);
    expect(compact.success).toBe(true);
    const compactWt = asRecord(asRecord(compact.data).worktrees);
    const detailWt = asRecord(asRecord(detail.data).worktrees);
    expect(compactWt).not.toHaveProperty('assignedTaskIds');
    expect(compactWt).not.toHaveProperty('readyTaskIds');
    expect(detailWt).toHaveProperty('assignedTaskIds');
    expect(estimateOutputTokens(compact.data)).toBeLessThanOrEqual(effectiveBudget('delegation_readiness'));
  });

  it('viewsContract_SynthesisReadiness_StaysUnderEffectiveBudget_StripsFindingsBreakdownByDefault', async () => {
    const streamId = 'sr';
    await store.append(streamId, {
      type: 'workflow.started',
      data: { featureId: streamId, workflowType: 'feature' },
    });

    const compact = await handleViewSynthesisReadiness({ workflowId: streamId }, tmpDir, store);
    const detail = await handleViewSynthesisReadiness({ workflowId: streamId, detail: true }, tmpDir, store);
    expect(compact.success).toBe(true);
    const compactReview = asRecord(asRecord(compact.data).review);
    const detailReview = asRecord(asRecord(detail.data).review);
    expect(compactReview).toHaveProperty('reviewPassed');
    expect(compactReview).not.toHaveProperty('findingsBySeverity');
    expect(detailReview).toHaveProperty('findingsBySeverity');
    expect(estimateOutputTokens(compact.data)).toBeLessThanOrEqual(effectiveBudget('synthesis_readiness'));
  });

  it('viewsContract_ShepherdStatus_StaysUnderEffectiveBudget_PagesPrs', async () => {
    const streamId = 'ss';
    await store.append(streamId, {
      type: 'workflow.started',
      data: { featureId: streamId, workflowType: 'feature' },
    });

    const compact = await handleViewShepherdStatus({ workflowId: streamId }, tmpDir, store);
    expect(compact.success).toBe(true);
    const page = asRecord(compact.data).page as Page;
    expect(page).toEqual(
      expect.objectContaining({ offset: 0, limit: DEFAULT_VIEW_ITEM_CAP, hasMore: expect.any(Boolean) }),
    );
    expect(estimateOutputTokens(compact.data)).toBeLessThanOrEqual(effectiveBudget('shepherd_status'));
  });

});
