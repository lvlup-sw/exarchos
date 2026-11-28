/**
 * Tests for the `exarchos_view` composite router. Mocks replace the view and stack
 * tool modules, so most tests assert only the routing and the envelope.
 * The `ps` action reaches the real worktree handler, so its test folds
 * `worktrees@v1` over a real `EventStore`.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { DispatchContext } from '../../../../src/dispatch/core/dispatch.js';
import { EventStore } from '../../../../src/events/store.js';
import { deriveRepoKey } from '../../../../src/utils/paths.js';

vi.mock('../../../../src/projections/views/tools.js', () => ({
  handleViewPipeline: vi.fn(),
  handleViewTasks: vi.fn(),
  handleViewWorkflowStatus: vi.fn(),
  handleViewDelegationTimeline: vi.fn(),
  handleViewDelegationReadiness: vi.fn(),
  handleViewSynthesisReadiness: vi.fn(),
  handleViewShepherdStatus: vi.fn(),
}));

vi.mock('../../../../src/verbs/stack/tools.js', () => ({
  handleStackStatus: vi.fn(),
  handleStackPlace: vi.fn(),
}));

import { handleView } from '../../../../src/projections/views/composite.js';
import {
  handleViewPipeline,
  handleViewTasks,
  handleViewWorkflowStatus,
  handleViewDelegationTimeline,
  handleViewDelegationReadiness,
  handleViewSynthesisReadiness,
  handleViewShepherdStatus,
} from '../../../../src/projections/views/tools.js';
import { handleStackStatus, handleStackPlace } from '../../../../src/verbs/stack/tools.js';

import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as nodePath from 'node:path';
import { rmrfAsync } from '../../../../tools/test-helpers/temp-dir.js';
import { WORKTREES_STREAM } from '../../../../src/verbs/worktree/handlers.js';
import type { WorktreeEntry } from '../../../../src/verbs/worktree/projections/worktrees.js';
import { isolatedSync } from '../../../../tools/test-helpers/spawn.js';

const STATE_DIR = '/tmp/test-state';

function makeCtx(stateDir: string): DispatchContext {
  return { stateDir, eventStore: new EventStore(stateDir), enableTelemetry: false };
}

const CTX = makeCtx(STATE_DIR);

describe('handleView', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  describe('pipeline', () => {
    /**
     * The composite passes `ctx.config` as the fourth argument and the caller repo
     * key as the fifth. `CTX` has no `cwd`, so the key comes from `process.cwd()`.
     */
    it('should delegate to handleViewPipeline', async () => {
      const expected = { success: true, data: { workflows: [], total: 0 } };
      vi.mocked(handleViewPipeline).mockResolvedValue(expected);
      const args = { action: 'pipeline', limit: 10, offset: 0 };

      const result = await handleView(args, CTX);

      expect(result.success).toBe(true);
      expect(result.data).toEqual({ workflows: [], total: 0 });
      expect((result as Record<string, unknown>).next_actions).toEqual([]);
      expect(handleViewPipeline).toHaveBeenCalledWith(
        { limit: 10, offset: 0 },
        STATE_DIR,
        CTX.eventStore,
        CTX.config,
        await isolatedSync(() => deriveRepoKey(process.cwd())),
      );
    }, 20000);
  });

  describe('tasks', () => {
    it('should delegate to handleViewTasks', async () => {
      const expected = { success: true, data: [] };
      vi.mocked(handleViewTasks).mockResolvedValue(expected);
      const args = {
        action: 'tasks',
        workflowId: 'wf-1',
        filter: { status: 'done' },
        limit: 5,
        offset: 2,
        fields: ['taskId', 'status'],
      };

      const result = await handleView(args, CTX);

      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
      expect((result as Record<string, unknown>).next_actions).toEqual([]);
      expect(handleViewTasks).toHaveBeenCalledWith(
        {
          workflowId: 'wf-1',
          filter: { status: 'done' },
          limit: 5,
          offset: 2,
          fields: ['taskId', 'status'],
        },
        STATE_DIR,
        CTX.eventStore,
      );
    });
  });

  describe('workflow_status', () => {
    it('should delegate to handleViewWorkflowStatus', async () => {
      const expected = { success: true, data: { phase: 'delegate' } };
      vi.mocked(handleViewWorkflowStatus).mockResolvedValue(expected);
      const args = { action: 'workflow_status', workflowId: 'wf-2' };

      const result = await handleView(args, CTX);

      expect(result.success).toBe(true);
      expect(result.data).toEqual({ phase: 'delegate' });
      expect((result as Record<string, unknown>).next_actions).toEqual([]);
      expect(handleViewWorkflowStatus).toHaveBeenCalledWith(
        { workflowId: 'wf-2' },
        STATE_DIR,
        CTX.eventStore,
      );
    });
  });

  describe('removed team_status', () => {
    it('should return UNKNOWN_ACTION for team_status', async () => {
      const args = { action: 'team_status', workflowId: 'wf-3' };

      const result = await handleView(args, CTX);

      expect(result.success).toBe(false);
      expect(result.error?.code).toBe('UNKNOWN_ACTION');
    });
  });

  describe('stack_status', () => {
    it('should delegate to handleStackStatus', async () => {
      const expected = { success: true, data: [] };
      vi.mocked(handleStackStatus).mockResolvedValue(expected);
      const args = {
        action: 'stack_status',
        streamId: 'stream-1',
        limit: 3,
        offset: 1,
      };

      const result = await handleView(args, CTX);

      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
      expect((result as Record<string, unknown>).next_actions).toEqual([]);
      expect(handleStackStatus).toHaveBeenCalledWith(
        { streamId: 'stream-1', limit: 3, offset: 1 },
        STATE_DIR,
        CTX.eventStore,
      );
    });
  });

  describe('stack_place', () => {
    /**
     * `stack_place` was the writer of `stack.position-filled`, and it is a retired action now.
     * The view router must not reach the writer.
     */
    it('ViewComposite_StackPlace_NoLongerRouted', async () => {
      const args = {
        action: 'stack_place',
        streamId: 'stream-1',
        position: 2,
        taskId: 'task-A',
      };

      const result = await handleView(args, CTX);

      expect(result.success).toBe(false);
      expect(handleStackPlace).not.toHaveBeenCalled();
    });
  });

  describe('delegation_timeline', () => {
    it('handleView_DelegationTimelineAction_DispatchesToHandler', async () => {
      const expected = {
        success: true,
        data: { featureId: '', tasks: [], bottleneck: null },
      };
      vi.mocked(handleViewDelegationTimeline).mockResolvedValue(expected);
      const args = { action: 'delegation_timeline', workflowId: 'test' };

      const result = await handleView(args, CTX);

      expect(result.success).toBe(true);
      expect(result.data).toEqual({ featureId: '', tasks: [], bottleneck: null });
      expect((result as Record<string, unknown>).next_actions).toEqual([]);
      expect(handleViewDelegationTimeline).toHaveBeenCalledWith(
        { workflowId: 'test' },
        STATE_DIR,
        CTX.eventStore,
      );
    });
  });

  describe('delegation_readiness', () => {
    it('HandleView_DelegationReadiness_RoutesToHandler', async () => {
      const expected = {
        success: true,
        data: {
          ready: false,
          blockers: ['Plan not yet approved'],
          plan: { approved: false, taskCount: 0 },
          quality: { queried: false, gatePassRate: 0, regressions: 0 },
          worktrees: { expected: 0, ready: 0, failed: 0 },
        },
      };
      vi.mocked(handleViewDelegationReadiness).mockResolvedValue(expected);
      const args = { action: 'delegation_readiness', workflowId: 'wf-dr' };

      const result = await handleView(args, CTX);

      expect(result.success).toBe(true);
      expect(result.data).toEqual({
        ready: false,
        blockers: ['Plan not yet approved'],
        plan: { approved: false, taskCount: 0 },
        quality: { queried: false, gatePassRate: 0, regressions: 0 },
        worktrees: { expected: 0, ready: 0, failed: 0 },
      });
      expect((result as Record<string, unknown>).next_actions).toEqual([]);
      expect(handleViewDelegationReadiness).toHaveBeenCalledWith(
        { workflowId: 'wf-dr' },
        STATE_DIR,
        CTX.eventStore,
      );
    });
  });

  describe('synthesis_readiness', () => {
    it('HandleView_SynthesisReadiness_RoutesToHandler', async () => {
      const expected = {
        success: true,
        data: {
          ready: false,
          blockers: ['No tasks assigned'],
          tasks: { total: 0, completed: 0, failed: 0 },
          review: { specPassed: false, qualityPassed: false, findingsBySeverity: {} },
          tests: { lastRunPassed: false, typecheckPassed: false, coveragePercent: 0 },
          stack: { restacked: false, conflicts: 0 },
        },
      };
      vi.mocked(handleViewSynthesisReadiness).mockResolvedValue(expected);
      const args = { action: 'synthesis_readiness', workflowId: 'wf-sr' };

      const result = await handleView(args, CTX);

      expect(result.success).toBe(true);
      expect(result.data).toEqual({
        ready: false,
        blockers: ['No tasks assigned'],
        tasks: { total: 0, completed: 0, failed: 0 },
        review: { specPassed: false, qualityPassed: false, findingsBySeverity: {} },
        tests: { lastRunPassed: false, typecheckPassed: false, coveragePercent: 0 },
        stack: { restacked: false, conflicts: 0 },
      });
      expect((result as Record<string, unknown>).next_actions).toEqual([]);
      expect(handleViewSynthesisReadiness).toHaveBeenCalledWith(
        { workflowId: 'wf-sr' },
        STATE_DIR,
        CTX.eventStore,
      );
    });
  });

  describe('shepherd_status', () => {
    it('HandleView_ShepherdStatus_RoutesToHandler', async () => {
      const expected = {
        success: true,
        data: {
          overallStatus: 'unknown',
          prs: [],
          iteration: 0,
          maxIterations: 5,
        },
      };
      vi.mocked(handleViewShepherdStatus).mockResolvedValue(expected);
      const args = { action: 'shepherd_status', workflowId: 'wf-ss' };

      const result = await handleView(args, CTX);

      expect(result.success).toBe(true);
      expect(result.data).toEqual({
        overallStatus: 'unknown',
        prs: [],
        iteration: 0,
        maxIterations: 5,
      });
      expect((result as Record<string, unknown>).next_actions).toEqual([]);
      expect(handleViewShepherdStatus).toHaveBeenCalledWith(
        { workflowId: 'wf-ss' },
        STATE_DIR,
        CTX.eventStore,
      );
    });
  });

  describe('unknown action', () => {
    it('HandleView_UnknownAction_IncludesAllViewActions', async () => {
      const args = { action: 'nonexistent' };

      const result = await handleView(args, CTX);

      expect(result.success).toBe(false);
      expect(result.error?.code).toBe('UNKNOWN_ACTION');
      const validTargets = (result.error as Record<string, unknown>)?.validTargets as string[];
      expect(validTargets).toContain('delegation_readiness');
      expect(validTargets).toContain('synthesis_readiness');
      expect(validTargets).toContain('shepherd_status');
      expect(validTargets).not.toContain('code_quality');
      expect(validTargets).not.toContain('telemetry');
    });

    it('should return error for unknown action', async () => {
      const args = { action: 'nonexistent' };

      const result = await handleView(args, CTX);

      expect(result.success).toBe(false);
      expect(result.error?.code).toBe('UNKNOWN_ACTION');
      expect(result.error?.message).toContain('nonexistent');
    });
  });

  describe('missing action', () => {
    it('should return error when action is not provided', async () => {
      const args = {};

      const result = await handleView(args, CTX);

      expect(result.success).toBe(false);
      expect(result.error?.code).toBe('UNKNOWN_ACTION');
    });
  });


  describe('Wave 5 — ExarchosViewDescribe_TelemetryActions_ExposeCorrelationFilters', () => {
    const TELEMETRY_ACTIONS = ['delegation_timeline'] as const;

    it('describe action returns schemas including operationId/correlationId/causationId for the kept correlated view action', async () => {
      const args = { action: 'describe', actions: [...TELEMETRY_ACTIONS] };
      const result = await handleView(args, CTX);

      expect(result.success).toBe(true);
      const data = result.data as Record<string, unknown>;

      for (const actionName of TELEMETRY_ACTIONS) {
        const actionInfo = data[actionName] as Record<string, unknown> | undefined;
        expect(actionInfo, `describe must include action: ${actionName}`).toBeDefined();
        const schema = actionInfo!.schema as { properties?: Record<string, unknown> };
        expect(
          schema,
          `${actionName}.schema must be present`,
        ).toBeDefined();
        const props = schema.properties ?? {};
        expect(
          props,
          `${actionName}.schema.properties must expose operationId`,
        ).toHaveProperty('operationId');
        expect(
          props,
          `${actionName}.schema.properties must expose correlationId`,
        ).toHaveProperty('correlationId');
        expect(
          props,
          `${actionName}.schema.properties must expose causationId`,
        ).toHaveProperty('causationId');
      }
    });

    /** If a correlation filter becomes required, dispatch rejects each caller that omits it. */
    it('describe action surfaces correlation filters as optional (not in required[])', async () => {
      const args = { action: 'describe', actions: [...TELEMETRY_ACTIONS] };
      const result = await handleView(args, CTX);

      expect(result.success).toBe(true);
      const data = result.data as Record<string, unknown>;

      for (const actionName of TELEMETRY_ACTIONS) {
        const actionInfo = data[actionName] as Record<string, unknown> | undefined;
        expect(actionInfo).toBeDefined();
        const schema = actionInfo!.schema as { required?: string[] };
        const required = schema.required ?? [];
        expect(
          required,
          `${actionName}.schema.required must NOT include operationId`,
        ).not.toContain('operationId');
        expect(
          required,
          `${actionName}.schema.required must NOT include correlationId`,
        ).not.toContain('correlationId');
        expect(
          required,
          `${actionName}.schema.required must NOT include causationId`,
        ).not.toContain('causationId');
      }
    });
  });
});

/**
 * The `ps` action reaches the real worktree handler. `ps` answers the liveness of
 * a launcher session from the `launch.executing_started` and `launch.executed`
 * pair in the `worktrees@v1` fold, with no process scan. The composite adds a
});

/**
 * The `ps` action reaches the real worktree handler. `ps` answers the liveness of
 * a launcher session from the `launch.executing_started` and `launch.executed`
 * pair in the `worktrees@v1` fold, with no process scan. The composite adds a
 * `next_actions` hint that states this.
 */
describe('ps — launcher-session liveness (DR-7, Task 018)', () => {
  const dirs: string[] = [];

  async function makeLiveCtx(): Promise<DispatchContext> {
    const stateDir = await mkdtemp(nodePath.join(tmpdir(), 'composite-ps-'));
    dirs.push(stateDir);
    const eventStore = new EventStore(stateDir);
    await eventStore.initialize();
    return { stateDir, eventStore, enableTelemetry: false };
  }

  afterEach(async () => {
    while (dirs.length > 0) {
      const d = dirs.pop();
      if (d) await rmrfAsync(d);
    }
  });

  async function seedReserved(ctx: DispatchContext, worktreeId: string): Promise<void> {
    await ctx.eventStore.append(
      WORKTREES_STREAM,
      {
        type: 'worktree.reserved',
        data: {
          worktreeId,
          path: worktreeId,
          featureId: null,
          ownerPid: 4242,
          ownerStartedAt: 'boot-4242',
          operationId: 'op-launch-018',
        },
      },
      { idempotencyKey: 'worktree.reserved:op-launch-018' },
    );
  }

  async function seedLaunch(
    ctx: DispatchContext,
    type: 'launch.executing_started' | 'launch.executed',
    data: Record<string, unknown> & { worktreeId: string },
  ): Promise<void> {
    await ctx.eventStore.append(
      WORKTREES_STREAM,
      { type, data: { ...data, instanceId: data.worktreeId } },
      { idempotencyKey: `${type}:${data.worktreeId}` },
    );
  }

  /**
   * The retired launcher reserved the worktree first, and then `launch.executing_started`
   * recorded the claim of the child. `ps` is a pure read of those rows. After
   * `launch.executed`, the launch column and its hint clear.
   */
  it('psView_LauncherSpawnedSession_AnswersFromLaunchEventsAlone', async () => {
    const ctx = await makeLiveCtx();
    const worktreeId = '/wlm/launch-018-wt';

    await seedReserved(ctx, worktreeId);
    await seedLaunch(ctx, 'launch.executing_started', {
      worktreeId,
      holderPid: 7777,
      holderStartedAt: 'boot-7777',
    });

    const inFlight = await handleView({ action: 'ps', scope: 'worktree' }, ctx);

    expect(inFlight.success).toBe(true);
    const inFlightData = inFlight.data as {
      launches: WorktreeEntry[];
      launchCount: number;
    };
    expect(inFlightData.launchCount).toBe(1);
    expect(inFlightData.launches[0].worktreeId).toBe(worktreeId);
    expect(inFlightData.launches[0].launch).toEqual({
      holderPid: 7777,
      holderStartedAt: 'boot-7777',
    });

    const affordances = (inFlight.next_actions ?? []) as ReadonlyArray<{
      verb?: string;
      reason?: string;
    }>;
    const launchHint = affordances.find(
      (a) => a.verb === 'ps' && /launch\.\* events alone/i.test(a.reason ?? ''),
    );
    expect(launchHint, 'ps must surface the launcher-liveness affordance').toBeDefined();

    await seedLaunch(ctx, 'launch.executed', { worktreeId, exitCode: 0 });
    const cleared = await handleView({ action: 'ps', scope: 'worktree' }, ctx);
    const clearedData = cleared.data as {
      launches: WorktreeEntry[];
      launchCount: number;
    };
    expect(clearedData.launchCount).toBe(0);
    expect(clearedData.launches).toEqual([]);
    const clearedAffordances = (cleared.next_actions ?? []) as ReadonlyArray<{
      verb?: string;
      reason?: string;
    }>;
    expect(
      clearedAffordances.some((a) => /launch\.\* events alone/i.test(a.reason ?? '')),
    ).toBe(false);
  });
});
