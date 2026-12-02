/** Verifies the Remit router with a real event store. */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import * as os from 'node:os';
import { handleOrchestrate } from '../../src/verbs/composite.js';
import { EventStore } from '../../src/events/store.js';
import { deriveRepoKey } from '../../src/utils/paths.js';
import { resetMaterializerCache } from '../../src/projections/views/tools.js';
import type { DispatchContext } from '../../src/dispatch/core/dispatch.js';
import { rmrfAsync } from '../../tools/test-helpers/temp-dir.js';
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
    it('should return UNKNOWN_ACTION for handleOrchestrate', async () => {
      const result = await handleOrchestrate({ action: 'nonexistent' }, ctx());
      expect(result.success).toBe(false);
      expect(result.error?.code).toBe('UNKNOWN_ACTION');
    });

  });
});

/**
 * Describe of a retired name refuses with the row of that name, as the adapters do.
 */
describe('Describe_UnknownName_Refuses', () => {
  it.each([
    ['remit_workflow', 'init'],
    ['remit_workflow', 'transition'],
    ['remit_event', 'append'],
    ['remit_orchestrate', 'task_claim'],
    ['remit_view', 'telemetry'],
  ] as const)('%s describe of %s refuses an unknown action', async (_formerTool, action) => {
    const result = await handleOrchestrate({ action: 'describe', actions: [action] }, ctx());
    expect(result.success).toBe(false);
    expect(result.error && 'code' in result.error ? result.error.code : undefined).toBe('UNKNOWN_ACTION');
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

      const viewResult = await handleOrchestrate(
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

      const inspected = await handleOrchestrate(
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
