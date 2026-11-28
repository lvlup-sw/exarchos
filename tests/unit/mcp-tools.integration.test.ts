/**
 * Tests for the four composite handlers: `handleWorkflow`, `handleEvent`, `handleView` and
 * `handleOrchestrate`. Each test uses real file-backed state and event stores in
 * a temporary directory.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import * as os from 'node:os';
import { handleWorkflow } from '../../src/workflow/composite.js';
import { handleEvent } from '../../src/events/composite.js';
import { handleView } from '../../src/projections/views/composite.js';
import { handleOrchestrate } from '../../src/verbs/composite.js';
import { EventStore } from '../../src/events/store.js';
import { deriveRepoKey } from '../../src/utils/paths.js';
import { resetMaterializerCache } from '../../src/projections/views/tools.js';
import type { DispatchContext } from '../../src/dispatch/core/dispatch.js';
import { rmrfAsync } from '../../tools/test-helpers/temp-dir.js';
import { ACTION_RETIRED, retiredActionOf } from '../../src/registry/retired-actions.js';
import { seedEvents, seedWorkflow, seedWorkflowStart } from '../helpers/seed-workflow.js';

function makeCtx(stateDir: string): DispatchContext {
  return { stateDir, eventStore: new EventStore(stateDir), enableTelemetry: false };
}

let tmpDir: string;

/** Makes a `DispatchContext` for the current `tmpDir`. */
function ctx(): DispatchContext {
  return makeCtx(tmpDir);
}

/** Resets the materializer cache, so a test cannot read the views of an earlier test. */
beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mcp-integration-'));
  resetMaterializerCache();
});

afterEach(async () => {
  resetMaterializerCache();
  await rmrfAsync(tmpDir);
});

describe('Unknown actions and kept composite reads', () => {
  describe('UnknownAction_AllTools_ReturnsError', () => {
    it('should return UNKNOWN_ACTION for handleWorkflow', async () => {
      const result = await handleWorkflow({ action: 'nonexistent' }, ctx());
      expect(result.success).toBe(false);
      expect(result.error?.code).toBe('UNKNOWN_ACTION');
    });

    it('should return UNKNOWN_ACTION for handleEvent', async () => {
      const result = await handleEvent({ action: 'nonexistent' }, ctx());
      expect(result.success).toBe(false);
      expect(result.error?.code).toBe('UNKNOWN_ACTION');
    });

    it('should return UNKNOWN_ACTION for handleView', async () => {
      const result = await handleView({ action: 'nonexistent' }, ctx());
      expect(result.success).toBe(false);
      expect(result.error?.code).toBe('UNKNOWN_ACTION');
    });

    it('should return UNKNOWN_ACTION for handleOrchestrate', async () => {
      const result = await handleOrchestrate({ action: 'nonexistent' }, ctx());
      expect(result.success).toBe(false);
      expect(result.error?.code).toBe('UNKNOWN_ACTION');
    });

  });
});

/**
 * Describe of a retired name refuses with the row of that name, as the adapters do.
 * Each composite passes its tool name, so the three tools act the same.
 */
describe('Describe_RetiredName_RefusesWithItsRow', () => {
  it.each([
    ['exarchos_workflow', 'init', 'exarchos prepare'],
    ['exarchos_workflow', 'transition', 'exarchos settle'],
    ['exarchos_event', 'append', 'exarchos settle'],
    ['exarchos_orchestrate', 'task_claim', 'exarchos prepare'],
    ['exarchos_view', 'telemetry', 'exarchos export'],
  ] as const)('%s describe of %s refuses with ACTION_RETIRED and the %s successor', async (tool, action, successor) => {
    const row = retiredActionOf(tool, { action });
    expect(row?.code).toBe(ACTION_RETIRED);
    expect(row?.successor).toBe(successor);
    const handler = tool === 'exarchos_workflow' ? handleWorkflow : tool === 'exarchos_event' ? handleEvent : tool === 'exarchos_view' ? handleView : handleOrchestrate;

    const result = await handler({ action: 'describe', actions: [action] }, ctx());

    expect(result.success).toBe(false);
    expect(result.error).toEqual({ code: ACTION_RETIRED, message: row?.message });
  });
});

describe('Task 8: View + Orchestrate Integration Tests', () => {
  describe('View_Inspect_ReflectsWorkflowEvents', () => {
    it('should return the inspect read reflecting workflow events', async () => {
      const pipelineCtx = ctx();
      await seedWorkflow(pipelineCtx.eventStore, 'pipeline-test', {
        workflowType: 'feature',
        repoRoot: deriveRepoKey(process.cwd()),
        stateDir: pipelineCtx.stateDir,
        patch: { 'artifacts.design': 'design.md' },
        phases: ['ideate', 'plan'],
      });

      const viewResult = await handleView(
        { action: 'inspect', featureId: 'pipeline-test' },
        ctx(),
      );

      expect(viewResult.success).toBe(true);
      const viewData = viewResult.data as { workflowExists: boolean; eventCount: number; state?: { phase?: string }; artifacts?: Record<string, unknown> };
      expect(viewData.workflowExists).toBe(true);
      expect(viewData.eventCount).toBeGreaterThanOrEqual(1);
      expect(viewData.state?.phase).toBe('plan');
      expect(viewData.artifacts?.design).toBe('design.md');
    });
  });

});

describe('Task 9: Cross-Tool Integration Tests', () => {
  describe('CrossTool_SeededRows_ViewMaterialization_Consistency', () => {
    it('should keep events and views consistent across seeded rows and materialization', async () => {
      const seedCtx = ctx();
      await seedWorkflowStart(seedCtx.eventStore, 'consistency-feat', { workflowType: 'feature', stateDir: seedCtx.stateDir });
      await seedEvents(seedCtx.eventStore, 'consistency-feat', [
        { type: 'task.assigned', data: { taskId: 'T1', title: 'First Task', status: 'pending' } },
        { type: 'task.assigned', data: { taskId: 'T2', title: 'Second Task', status: 'pending' } },
      ]);

      const events = await seedCtx.eventStore.query('consistency-feat');
      expect(events.length).toBeGreaterThanOrEqual(3);
      expect(events.filter((e) => e.type === 'task.assigned')).toHaveLength(2);

      const inspected = await handleView(
        { action: 'inspect', featureId: 'consistency-feat' },
        ctx(),
      );
      expect(inspected.success).toBe(true);
      const data = inspected.data as { eventCount: number; state?: unknown; taskProgress?: { total: number } };
      expect(data.taskProgress?.total).toBe(2);
      expect(data.eventCount).toBe(events.length);
      expect(data.state).toBeDefined();
    });
  });
});
