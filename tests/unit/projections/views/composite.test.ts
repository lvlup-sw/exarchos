/**
 * Tests for the `exarchos_view` composite router. The router keeps `inspect`, `export` and
 * `describe`. A retired view name and an unknown name both get `UNKNOWN_ACTION` from the router,
 * because the adapters refuse a retired name before dispatch.
 */
import { describe, it, expect } from 'vitest';
import type { DispatchContext } from '../../../../src/dispatch/core/dispatch.js';
import { EventStore } from '../../../../src/events/store.js';
import { handleView } from '../../../../src/projections/views/composite.js';

const STATE_DIR = '/tmp/test-state';

function makeCtx(stateDir: string): DispatchContext {
  return { stateDir, eventStore: new EventStore(stateDir), enableTelemetry: false };
}

const CTX = makeCtx(STATE_DIR);

describe('handleView', () => {
  describe('removed team_status', () => {
    it('should return UNKNOWN_ACTION for team_status', async () => {
      const args = { action: 'team_status', workflowId: 'wf-3' };

      const result = await handleView(args, CTX);

      expect(result.success).toBe(false);
      expect(result.error?.code).toBe('UNKNOWN_ACTION');
    });
  });

  describe('stack_place', () => {
    /**
     * `stack_place` was the writer of `stack.position-filled`, and it is a retired action now.
     * The view router must not reach a writer.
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
      expect(result.error?.code).toBe('UNKNOWN_ACTION');
    });
  });

  describe('retired workflow views', () => {
    /** The router holds no arm for a retired workflow view, so a call that skips the adapters gets no fold. */
    it.each([
      'pipeline',
      'tasks',
      'workflow_status',
      'stack_status',
      'delegation_timeline',
      'delegation_readiness',
      'synthesis_readiness',
      'shepherd_status',
      'invariants_effective',
      'worktrees',
      'ps',
      'wait',
    ])('ViewComposite_RetiredView_%s_NoLongerRouted', async (action) => {
      const result = await handleView({ action }, CTX);

      expect(result.success).toBe(false);
      expect(result.error?.code).toBe('UNKNOWN_ACTION');
    });
  });

  describe('unknown action', () => {
    it('HandleView_UnknownAction_IncludesAllViewActions', async () => {
      const args = { action: 'nonexistent' };

      const result = await handleView(args, CTX);

      expect(result.success).toBe(false);
      expect(result.error?.code).toBe('UNKNOWN_ACTION');
      const validTargets = (result.error as Record<string, unknown>)?.validTargets as string[];
      expect(validTargets).toEqual(['inspect', 'export', 'describe']);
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
});
