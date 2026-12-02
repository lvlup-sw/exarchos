import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as path from 'node:path';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';

import { EventStore } from '../../../../../src/events/store.js';
import { rmrfAsync } from '../../../../../tools/test-helpers/temp-dir.js';
import type { DispatchContext } from '../../../../../src/dispatch/core/dispatch.js';
import { handleViewInspect, InspectOutputSchema } from '../../../../../src/projections/views/lifecycle/inspect.js';
import { handleOrchestrate } from '../../../../../src/verbs/composite.js';
import { TOOL_REGISTRY, buildToolDescription } from '../../../../../src/registry.js';
import { prepared } from '../../../../helpers/capsule/prepared-authority.js';

let tempDir: string;
let eventStore: EventStore;
let ctx: DispatchContext;

beforeEach(async () => {
  tempDir = await mkdtemp(path.join(tmpdir(), 'inspect-test-'));
  eventStore = new EventStore(tempDir);
  await eventStore.initialize();
  ctx = { stateDir: tempDir, eventStore, enableTelemetry: false };
});

afterEach(async () => {
  await eventStore.close?.();
  await rmrfAsync(tempDir);
});

/** Seeds a feature workflow with two tasks. The last event carries the correlation tuple that `inspect` returns. */
async function seedWorkflow(streamId: string): Promise<void> {
  await eventStore.append(streamId, {
    type: 'workflow.started',
    data: { featureId: streamId, workflowType: 'feature' },
  });
  await eventStore.append(streamId, { type: 'workflow.transition', data: { to: 'delegate' } });
  await eventStore.append(streamId, {
    type: 'state.patched',
    data: {
      featureId: streamId,
      patch: {
        'artifacts.design': 'docs/specs/2026-07-13-feature.md',
        'artifacts.plan': 'docs/specs/2026-07-13-feature.md',
      },
    },
  });
  await eventStore.append(streamId, {
    type: 'task.assigned',
    data: { taskId: 't1', title: 'Build handler', branch: 'feat/t1' },
  });
  await eventStore.append(streamId, { type: 'task.completed', data: { taskId: 't1' } });
  await eventStore.append(streamId, {
    type: 'task.assigned',
    data: { taskId: 't2', title: 'Wire route', branch: 'feat/t2' },
    operationId: 'op-inspect-1',
    correlationId: streamId,
    causationId: 'cause-42',
  });
}

/** Parses the action names in the `Actions:` line of a slim description. */
function advertisedActions(slim: string | undefined): string[] {
  if (!slim) return [];
  const m = slim.match(/Actions:\s*([^\n]+)/);
  if (!m) return [];
  return m[1].split(',').map((s) => s.trim()).filter(Boolean);
}

describe('inspect (DR-4 single-workflow projection)', () => {
  /**
   * An unknown featureId gives a success result with `workflowExists: false`, not an error envelope.
   * The store holds one other workflow, and the probe must append no event to either stream.
   */
  it('Inspect_UnknownFeatureId_WorkflowExistsFalseNoSideEffect', async () => {
    const other = 'other-feature';
    await seedWorkflow(other);
    const unknown = 'never-initted-feature';

    const unknownBefore = (await eventStore.query(unknown)).length;
    const otherBefore = (await eventStore.query(other)).length;
    expect(unknownBefore).toBe(0);
    expect(otherBefore).toBeGreaterThan(0);

    const res = await handleViewInspect({ featureId: unknown }, ctx);

    expect(res.success).toBe(true);
    const data = (res as { data: Record<string, unknown> }).data;
    expect(data.workflowExists).toBe(false);
    expect(data.recentEvents).toEqual([]);
    expect(data.eventCount).toBe(0);
    expect((res._meta as Record<string, unknown>).workflowExists).toBe(false);

    const unknownAfter = (await eventStore.query(unknown)).length;
    const otherAfter = (await eventStore.query(other)).length;
    expect(unknownAfter).toBe(unknownBefore);
    expect(otherAfter).toBe(otherBefore);
  });

  /** The call goes through the verb router, so the schema parses the result in the real envelope. */
  it('Inspect_KnownWorkflow_ReturnsStateEventsArtifacts', async () => {
    const streamId = 'shipped-feature';
    await seedWorkflow(streamId);

    const res = await handleOrchestrate({ action: 'inspect', featureId: streamId }, ctx);
    expect(res.success).toBe(true);
    expect(
      InspectOutputSchema.safeParse(res).success,
      'inspect envelope must validate against its registered outputSchema',
    ).toBe(true);

    const data = (res as { data: Record<string, unknown> }).data;
    expect(data.workflowExists).toBe(true);

    const state = data.state as Record<string, unknown>;
    expect(state.phase).toBe('delegate');
    expect(state.workflowType).toBe('feature');

    const artifacts = data.artifacts as Record<string, unknown>;
    expect(artifacts.design).toBe('docs/specs/2026-07-13-feature.md');
    expect(artifacts.plan).toBe('docs/specs/2026-07-13-feature.md');

    const taskProgress = data.taskProgress as {
      total: number;
      byStatus: Record<string, number>;
      tasks: Array<Record<string, unknown>>;
    };
    expect(taskProgress.total).toBe(2);
    expect(taskProgress.byStatus.complete).toBe(1);
    expect(taskProgress.byStatus.pending).toBe(1);
    expect(taskProgress.tasks.map((t) => t.id)).toEqual(['t1', 't2']);

    const recentEvents = data.recentEvents as Array<{ type: string; sequence: number }>;
    expect(recentEvents.length).toBe(6);
    expect(recentEvents[0].type).toBe('workflow.started');
    expect(recentEvents[recentEvents.length - 1].type).toBe('task.assigned');
    expect(recentEvents[recentEvents.length - 1].sequence).toBe(6);
    expect(data.eventCount).toBe(6);

    const correlation = data.correlation as Record<string, unknown>;
    expect(correlation.operationId).toBe('op-inspect-1');
    expect(correlation.correlationId).toBe(streamId);
    expect(correlation.causationId).toBe('cause-42');
  });

  /** `limit` bounds only the tail of recent events. The task progress and the event count stay complete. */
  it('Inspect_KnownWorkflow_LimitBoundsRecentEventTail', async () => {
    const streamId = 'bounded-feature';
    await seedWorkflow(streamId);
    const { data: preparedData } = prepared();
    await eventStore.append(streamId, { type: 'workflow.prepared', data: preparedData });
    await eventStore.append(streamId, {
      type: 'execution.settled',
      data: {
        operationId: 'settle-batch',
        workflowId: streamId,
        capsuleVersion: 1,
        definitionVersion: 'definition',
        batchId: 'batch',
        outcome: 'deviation-pending',
        acceptedTasks: [],
        findingCounts: [{ kind: 'critic-blocked', count: 1 }],
        adjudicated: { claims: 1, requiredResults: 0, fields: 0, evidence: 0, deviations: 0, verification: 0 },
        requestDigest: 'request',
        bundleRefs: preparedData.bundleRefs,
      },
    });
    await eventStore.append(streamId, { type: 'workflow.prepared', data: { ...preparedData, capsuleVersion: 2 } });
    await eventStore.append(streamId, { type: 'task.assigned', data: { taskId: 't3', title: 'Verify' } });
    const before = await eventStore.query(streamId);

    const res = await handleOrchestrate({ action: 'inspect', featureId: streamId, limit: 2 }, ctx);
    expect(res.success).toBe(true);
    const data = (res as { data: Record<string, unknown> }).data;
    const recentEvents = data.recentEvents as Array<{ sequence: number }>;
    expect(recentEvents.length).toBe(2);
    expect(recentEvents.map((e) => e.sequence)).toEqual([9, 10]);
    expect((data.taskProgress as { total: number }).total).toBe(3);
    expect(data.eventCount).toBe(10);
    expect(data.capsuleVersion).toBe(2);
    expect(data.lastSettlement).toEqual({
      batchId: 'batch',
      capsuleVersion: 1,
      outcome: 'deviation-pending',
      findingCounts: [{ kind: 'critic-blocked', count: 1 }],
    });
    expect(InspectOutputSchema.safeParse(res).success).toBe(true);
    expect(await eventStore.query(streamId)).toEqual(before);
  });

  it('Inspect_AtSequence_FoldsOnlyTheRequestedHistory', async () => {
    const featureId = 'as-of-sequence';
    await seedWorkflow(featureId);
    const query = vi.spyOn(eventStore, 'query');
    const result = await handleOrchestrate({ action: 'inspect', featureId, at: '4', limit: 2 }, ctx);
    expect(query).toHaveBeenCalledTimes(1);
    query.mockRestore();

    expect(result).toMatchObject({
      success: true,
      data: {
        at: { untilSequence: 4 },
        state: { phase: 'delegate' },
        taskProgress: { total: 1, tasks: [{ id: 't1', status: 'pending' }] },
        eventCount: 4,
        recentEvents: [{ sequence: 3 }, { sequence: 4 }],
      },
    });
    expect(result.data).not.toHaveProperty('correlation');
    expect(InspectOutputSchema.safeParse(result).success).toBe(true);
  });

  it('Inspect_AtTimestamp_UsesTheSameBoundForDataAndEventTail', async () => {
    const featureId = 'as-of-timestamp';
    const start = await eventStore.append(featureId, {
      type: 'workflow.started',
      timestamp: '2026-06-20T00:00:00.000Z',
      data: { featureId, workflowType: 'feature' },
    });
    await eventStore.append(featureId, {
      type: 'workflow.transition',
      timestamp: '2026-06-20T00:00:01.000Z',
      data: { to: 'delegate' },
    });

    const result = await handleOrchestrate({ action: 'inspect', featureId, at: start.timestamp }, ctx);
    expect(result).toMatchObject({
      success: true,
      data: {
        at: { untilTimestamp: start.timestamp },
        state: { phase: 'plan' },
        eventCount: 1,
        recentEvents: [{ sequence: 1 }],
      },
    });
  });

  it('Inspect_Diff_UsesTheSameHistoryForBothBounds', async () => {
    const featureId = 'history-diff';
    await seedWorkflow(featureId);
    const query = vi.spyOn(eventStore, 'query');
    const result = await handleOrchestrate({ action: 'inspect', featureId, diff: '4..6' }, ctx);
    expect(query).toHaveBeenCalledTimes(1);
    query.mockRestore();

    expect(result).toMatchObject({
      success: true,
      data: {
        diff: {
          from: { untilSequence: 4 },
          to: { untilSequence: 6 },
          added: { 'tasks.t2.id': 't2' },
          changed: { 'tasks.t1.status': { from: 'pending', to: 'complete' } },
        },
        eventCount: 6,
      },
    });
    expect(InspectOutputSchema.safeParse(result).success).toBe(true);
  });

  it('Inspect_FirstWhen_FindsATransientMatchByTaskIdAndEscapedPath', async () => {
    const featureId = 'first-when';
    await seedWorkflow(featureId);
    await eventStore.append(featureId, { type: 'task.assigned', data: { taskId: 't.3', title: 'Transient task' } });
    await eventStore.append(featureId, { type: 'task.completed', data: { taskId: 't.3' } });

    const result = await handleOrchestrate({
      action: 'inspect', featureId, firstWhen: 'tasks.t\\.3.status=pending', limit: 1,
    }, ctx);
    expect(result).toMatchObject({
      success: true,
      data: {
        firstWhen: { path: 'tasks.t\\.3.status', equals: 'pending', match: { sequence: 7 } },
        taskProgress: { tasks: [
          { id: 't1', status: 'complete' },
          { id: 't2', status: 'pending' },
          { id: 't.3', status: 'pending' },
        ] },
        eventCount: 7,
        recentEvents: [{ sequence: 7 }],
      },
    });
    expect(InspectOutputSchema.safeParse(result).success).toBe(true);

    const miss = await handleOrchestrate({ action: 'inspect', featureId, firstWhen: 'phase=never' }, ctx);
    expect(miss).toMatchObject({ success: true, data: { firstWhen: { match: null }, eventCount: 8 } });
    expect(miss.data).not.toHaveProperty('state');
  });

  it.each([
    { at: 'not-a-bound' },
    { at: '2026-13-37T00:00:00.000Z' },
    { diff: '1..2..3' },
    { firstWhen: 'phase' },
    { at: '1', follow: true },
  ])('Inspect_InvalidHistoricalFlags_ReturnInvalidInputWithoutQuerying', async (params) => {
    const query = vi.spyOn(eventStore, 'query');
    const result = await handleViewInspect({ featureId: 'unread', ...params }, ctx);
    expect(result).toMatchObject({ success: false, error: { code: 'INVALID_INPUT' } });
    expect(query).not.toHaveBeenCalled();
    query.mockRestore();
  });

  it('Inspect_UnknownFeatureId_MissingFeatureId_ReturnsInvalidInput', async () => {
    const res = await handleViewInspect({}, ctx);
    expect(res.success).toBe(false);
    expect((res as { error: { code: string } }).error.code).toBe('INVALID_INPUT');
  });

  /**
   * One visible tool named remit holds inspect.
   * Its slim description equals slimDescription and names every public verb.
   */
  it('Inspect_SchemaDescribe_OneRemitTool_ListsTheVerbs', () => {
    const visible = TOOL_REGISTRY.filter((t) => !t.hidden);
    expect(visible.map((t) => t.name)).toEqual(['remit']);
    expect(TOOL_REGISTRY).toHaveLength(1);

    const view = TOOL_REGISTRY.find((t) => t.name === 'remit')!;
    expect(view.actions.map((a) => a.name)).toContain('inspect');
    expect(TOOL_REGISTRY.map((t) => t.name)).not.toContain('inspect');

    const slim = buildToolDescription(view, true);
    expect(slim).toBe(view.slimDescription);
    expect(slim).toContain(
      'doctor, onboard, prepare, read_prepared_capsule, settle, feedback, inspect, export, describe',
    );
  });
});
