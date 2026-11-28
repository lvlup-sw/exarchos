/**
 * Tests that `handleOrchestrate` routes each action to its handler and wraps a success in the envelope.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { ToolResult } from '../../../src/format.js';
import type { DispatchContext } from '../../../src/dispatch/core/dispatch.js';
import { EventStore } from '../../../src/events/store.js';

vi.mock('../../../src/verbs/tasks/tools.js', () => ({
  handleTaskComplete: vi.fn(),
}));

vi.mock('../../../src/verbs/doctor/index.js', () => ({
  handleDoctor: vi.fn(),
}));

import { handleTaskComplete } from '../../../src/verbs/tasks/tools.js';
import { handleDoctor } from '../../../src/verbs/doctor/index.js';
import { TOOL_REGISTRY } from '../../../src/registry.js';
import { handleOrchestrate } from '../../../src/verbs/composite.js';

const STATE_DIR = '/tmp/test-state';

function makeCtx(stateDir: string): DispatchContext {
  return { stateDir, eventStore: new EventStore(stateDir), enableTelemetry: false };
}

const CTX = makeCtx(STATE_DIR);

function successResult(data: unknown): ToolResult {
  return { success: true, data };
}

/**
 * Asserts that the composite wraps a success in the envelope.
 * The result keeps the handler `data` and carries `_meta`, `_perf.ms` and an empty `next_actions` array.
 * `wrap()` builds a new object, so a reference-equality check does not apply.
 */
function expectEnvelopedSuccess(result: ToolResult, expected: ToolResult): void {
  expect(result.success).toBe(true);
  expect(result.data).toEqual(expected.data);
  const env = result as unknown as Record<string, unknown>;
  expect(Array.isArray(env.next_actions)).toBe(true);
  expect((env.next_actions as unknown[]).length).toBe(0);
  expect(env._meta).toBeTypeOf('object');
  expect(env._perf).toBeTypeOf('object');
  expect(typeof (env._perf as Record<string, unknown>).ms).toBe('number');
}

describe('handleOrchestrate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('task actions', () => {

    it('handleOrchestrate_TaskComplete_DelegatesToHandleTaskComplete', async () => {
      const expected = successResult({ streamId: 's1', sequence: 2, type: 'task.completed' });
      vi.mocked(handleTaskComplete).mockResolvedValue(expected);
      const args = {
        action: 'task_complete',
        taskId: 't1',
        result: { artifacts: ['file.ts'] },
        streamId: 's1',
      };

      const result = await handleOrchestrate(args, CTX);

      expectEnvelopedSuccess(result, expected);
      expect(handleTaskComplete).toHaveBeenCalledWith(
        { taskId: 't1', result: { artifacts: ['file.ts'] }, streamId: 's1' },
        STATE_DIR,
        CTX.eventStore,
      );
    });

  });

  describe('composite actions', () => {

    /** A caller copy of a retired verifier term never reaches the task completion handler. */
    it('HandleOrchestrate_LifecycleActions_DropACallerCopyOfARetiredVerifierTerm', async () => {
      const ctx: DispatchContext = { ...CTX };
      const expected = successResult({ passed: true });
      vi.mocked(handleTaskComplete).mockResolvedValue(expected);

      await handleOrchestrate({ action: 'task_complete', featureId: 'feat-1', taskId: 'T1', hostCheck: 'caller copy' }, ctx);

      expect(vi.mocked(handleTaskComplete).mock.calls).toEqual([[{ featureId: 'feat-1', taskId: 'T1' }, STATE_DIR, CTX.eventStore]]);
    });

  });

  describe('removed team actions', () => {
    it('should reject removed team actions', async () => {
      for (const action of ['team_spawn', 'team_message', 'team_broadcast', 'team_shutdown', 'team_status']) {
        const result = await handleOrchestrate({ action }, makeCtx('/tmp/test'));
        expect(result.success).toBe(false);
        expect(result.error?.code).toBe('UNKNOWN_ACTION');
      }
    });
  });

  describe('describe routing', () => {
    /** describe refuses a retired orchestrate name with the code and the message of its row. */
    it('HandleOrchestrate_DescribeOfARetiredCheck_RefusesWithItsRow', async () => {
      const result = await handleOrchestrate({ action: 'describe', actions: ['check_static_analysis'] }, CTX);

      expect(result.success).toBe(false);
      expect(result.error?.code).toBe('ACTION_RETIRED');
      expect(result.error?.message).toContain('Settle runs it as an internal step');
    });

    /** The file does not mock `describe`. It reads the schemas from the live registry. */
    it('HandleOrchestrate_Describe_RoutesToDescribeHandler', async () => {
      const args = { action: 'describe', actions: ['settle'] };

      const result = await handleOrchestrate(args, CTX);

      expect(result.success).toBe(true);
      const data = result.data as Record<string, unknown>;
      expect(data).toHaveProperty('settle');
      const desc = data['settle'] as Record<string, unknown>;
      expect(desc).toHaveProperty('description');
      expect(desc).toHaveProperty('schema');
    });
  });

  describe('doctor routing', () => {
    it('OrchestrateComposite_DispatchDoctorAction_InvokesHandleDoctor', async () => {
      const expected = successResult({
        checks: [],
        summary: { passed: 0, warnings: 0, failed: 0, skipped: 0 },
      });
      vi.mocked(handleDoctor).mockResolvedValue(expected);
      const args = { action: 'doctor', timeoutMs: 1500 };

      const result = await handleOrchestrate(args, CTX);

      expectEnvelopedSuccess(result, expected);
      expect(handleDoctor).toHaveBeenCalledTimes(1);
      const call = vi.mocked(handleDoctor).mock.calls[0];
      expect(call[0]).toEqual({ timeoutMs: 1500 });
      expect(call[1]).toBe(CTX);
    });

    /** Dispatch validation reads the orchestrate action registry, so `doctor` must be in it to pass the schema check. */
    it('OrchestrateRegistry_ActionList_IncludesDoctor', () => {
      const orchestrate = TOOL_REGISTRY.find((t) => t.name === 'exarchos_orchestrate');
      expect(orchestrate).toBeDefined();

      const actionNames = orchestrate!.actions.map((a) => a.name);
      expect(actionNames).toContain('doctor');
    });
  });

  describe('VCS actions', () => {
    /** The provider reads and writes are retired, so the orchestrate registry and the router hold none of them. */
    it('OrchestrateRegistry_ActionList_ExcludesRetiredVcsActions', () => {
      const orchestrate = TOOL_REGISTRY.find((t) => t.name === 'exarchos_orchestrate');
      expect(orchestrate).toBeDefined();
      const actionNames = orchestrate?.actions.map((a) => a.name) ?? [];
      for (const retired of ['check_ci', 'list_prs', 'get_pr_comments', 'assess_stack', 'create_pr', 'merge_pr', 'add_pr_comment', 'create_issue']) {
        expect(actionNames).not.toContain(retired);
      }
    });
  });

  describe('init routing', () => {
    /** The registry lists `onboard` and not `init`. The `onboard` action produces the `init` outputs through the GENERATE writers. */
    it('OrchestrateRegistry_ActionList_SwapsInitForOnboard', () => {
      const orchestrate = TOOL_REGISTRY.find((t) => t.name === 'exarchos_orchestrate');
      expect(orchestrate).toBeDefined();
      const actionNames = orchestrate!.actions.map((a) => a.name);
      expect(actionNames).not.toContain('init');
      expect(actionNames).toContain('onboard');
    });
  });

  describe('merge orchestrate routing', () => {
    /**
     * The local merge actions are retired. The registry lists neither of them, and the router has no route for them.
     * The adapters refuse a call of either one before dispatch, from the closed retired-action table.
     */
    it('OrchestrateRegistry_ActionList_ExcludesRetiredMergeActions', async () => {
      const orchestrate = TOOL_REGISTRY.find((t) => t.name === 'exarchos_orchestrate');
      expect(orchestrate).toBeDefined();
      const actionNames = orchestrate!.actions.map((a) => a.name);
      for (const retired of ['merge_orchestrate', 'serialize_merge']) {
        expect(actionNames).not.toContain(retired);
        const result = await handleOrchestrate({ action: retired, featureId: 'feat-x' }, CTX);
        expect(result.success).toBe(false);
        expect(result.error?.code).toBe('UNKNOWN_ACTION');
      }
    });
  });

  describe('error handling', () => {
    it('handleOrchestrate_UnknownAction_ReturnsError', async () => {
      const args = { action: 'unknown_action' };

      const result = await handleOrchestrate(args, CTX);

      expect(result.success).toBe(false);
      expect(result.error?.code).toBe('UNKNOWN_ACTION');
      expect(result.error?.message).toContain('unknown_action');
    });
  });

});
