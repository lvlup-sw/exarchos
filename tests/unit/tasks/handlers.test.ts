import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as path from 'node:path';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { EventStore, SequenceConflictError } from '../../../src/events/store.js';
import {
  handleTaskComplete,
  resetModuleEventStore,
} from '../../../src/verbs/tasks/tools.js';
import {
  resetMaterializerCache,
} from '../../../src/projections/views/tools.js';
import { rmrfAsync } from '../../../tools/test-helpers/temp-dir.js';
import { seedStaticAnalysisVerdict } from '../../helpers/static-analysis-verdict.js';

let tempDir: string;
let store: EventStore;

beforeEach(async () => {
  resetModuleEventStore();
  resetMaterializerCache();
  tempDir = await mkdtemp(path.join(tmpdir(), 'task-tools-test-'));
  store = new EventStore(tempDir);
});

afterEach(async () => {
  resetMaterializerCache();
  await rmrfAsync(tempDir);
});

/**
 * `handleTaskComplete` needs a passing static-analysis runner verdict, so each success test seeds one.
 * The handler does not read the `tdd-compliance` event that those tests also seed.
 */
describe('handleTaskComplete', () => {
  it('with artifacts emits completed event', async () => {
    await store.append('wf-001', {
      type: 'gate.executed',
      data: { gateName: 'tdd-compliance', layer: 'task', passed: true, details: { taskId: 't1' } },
    });
    await seedStaticAnalysisVerdict(store, { streamId: 'wf-001', taskId: 't1', stateDir: tempDir });

    const result = await handleTaskComplete(
      {
        taskId: 't1',
        result: { artifacts: ['login.ts', 'login.test.ts'], duration: 120 },
        streamId: 'wf-001',
      },
      tempDir,
      store,
    );

    expect(result.success).toBe(true);

    const events = await store.query('wf-001', { type: 'task.completed' });
    expect(events).toHaveLength(1);
    expect(events[0].data).toEqual(
      expect.objectContaining({
        taskId: 't1',
        artifacts: ['login.ts', 'login.test.ts'],
        duration: 120,
      }),
    );
  });

  it('without result still emits completed event', async () => {
    await store.append('wf-001', {
      type: 'gate.executed',
      data: { gateName: 'tdd-compliance', layer: 'task', passed: true, details: { taskId: 't1' } },
    });
    await seedStaticAnalysisVerdict(store, { streamId: 'wf-001', taskId: 't1', stateDir: tempDir });

    const result = await handleTaskComplete(
      { taskId: 't1', streamId: 'wf-001' },
      tempDir,
      store,
    );

    expect(result.success).toBe(true);

    const events = await store.query('wf-001', { type: 'task.completed' });
    expect(events).toHaveLength(1);
    expect(events[0].data).toEqual(
      expect.objectContaining({ taskId: 't1' }),
    );
  });

  it('empty taskId returns INVALID_INPUT', async () => {
    const result = await handleTaskComplete(
      { taskId: '', streamId: 'wf-001' },
      tempDir,
      store,
    );

    expect(result.success).toBe(false);
    expect(result.error?.code).toBe('INVALID_INPUT');
    expect(result.error?.message).toBe('taskId is required');
  });

  /** The message names `streamId` and the `featureId` alias. The test does not pin the full text. */
  it('missing streamId returns error', async () => {
    const result = await handleTaskComplete(
      { taskId: 't1', streamId: '' },
      tempDir,
      store,
    );

    expect(result.success).toBe(false);
    expect(result.error?.code).toBe('INVALID_INPUT');
    expect(result.error?.message).toContain('streamId is required');
    expect(result.error?.message).toContain('featureId');
  });

  it('with artifacts but no duration only includes artifacts in event data', async () => {
    await store.append('wf-002', {
      type: 'gate.executed',
      data: { gateName: 'tdd-compliance', layer: 'task', passed: true, details: { taskId: 't1' } },
    });
    await seedStaticAnalysisVerdict(store, { streamId: 'wf-002', taskId: 't1', stateDir: tempDir });

    const result = await handleTaskComplete(
      {
        taskId: 't1',
        result: { artifacts: ['auth.ts', 'auth.test.ts'] },
        streamId: 'wf-002',
      },
      tempDir,
      store,
    );

    expect(result.success).toBe(true);

    const events = await store.query('wf-002', { type: 'task.completed' });
    expect(events).toHaveLength(1);
    expect(events[0].data).toEqual(
      expect.objectContaining({
        taskId: 't1',
        artifacts: ['auth.ts', 'auth.test.ts'],
      }),
    );
    expect((events[0].data as Record<string, unknown>).duration).toBeUndefined();
  });

  it('success returns EventAck with only streamId, sequence, type keys', async () => {
    await store.append('wf-001', {
      type: 'gate.executed',
      data: { gateName: 'tdd-compliance', layer: 'task', passed: true, details: { taskId: 't1' } },
    });
    await seedStaticAnalysisVerdict(store, { streamId: 'wf-001', taskId: 't1', stateDir: tempDir });

    const result = await handleTaskComplete(
      { taskId: 't1', streamId: 'wf-001' },
      tempDir,
      store,
    );

    expect(result.success).toBe(true);
    expect(result.data).toBeDefined();
    const keys = Object.keys(result.data as Record<string, unknown>).sort();
    expect(keys).toEqual(['sequence', 'streamId', 'type']);
  });

  /** The store holds no gate event, so the gate check fails before the handler appends. */
  it('store.append() failure returns GATE_NOT_PASSED when no gate event exists', async () => {
    const result = await handleTaskComplete(
      { taskId: 't1', streamId: 'wf-001' },
      '/nonexistent/path/complete-test',
      store,
    );

    expect(result.success).toBe(false);
    expect(result.error?.code).toBe('GATE_NOT_PASSED');
  });
});

/**
 * `static-analysis` is a blocking gate, so no caller evidence replaces its `gate.executed` event.
 * The evidence type, the `passed` flag and the output do not change that result.
 */
describe('handleTaskComplete evidence cannot satisfy a blocking gate (DR-2)', () => {
  /** The handler also writes no `task.completed` event. */
  it('handleTaskComplete_ManualEvidencePassed_DoesNotBypassGates', async () => {
    const result = await handleTaskComplete(
      {
        taskId: 't-manual',
        evidence: { type: 'manual', output: 'docs-only task', passed: true },
        streamId: 'wf-manual',
      },
      tempDir,
      store,
    );

    expect(result.success).toBe(false);
    expect(result.error?.code).toBe('GATE_NOT_PASSED');

    const events = await store.query('wf-manual', { type: 'task.completed' });
    expect(events).toHaveLength(0);
  });

  it('handleTaskComplete_ManualEvidenceFailed_StillRequiresGates', async () => {
    const result = await handleTaskComplete(
      {
        taskId: 't-manual-fail',
        evidence: { type: 'manual', output: 'did not pass', passed: false },
        streamId: 'wf-manual-fail',
      },
      tempDir,
      store,
    );

    expect(result.success).toBe(false);
    expect(result.error?.code).toBe('GATE_NOT_PASSED');
  });

  it('handleTaskComplete_NonManualEvidenceWithPassedAndOutput_DoesNotBypassGates', async () => {
    const result = await handleTaskComplete(
      {
        taskId: 't-test-type',
        evidence: { type: 'test', output: 'all passed', passed: true },
        streamId: 'wf-test-type',
      },
      tempDir,
      store,
    );

    expect(result.success).toBe(false);
    expect(result.error?.code).toBe('GATE_NOT_PASSED');
  });

  it('handleTaskComplete_NonManualEvidenceWithEmptyOutput_StillRequiresGates', async () => {
    const result = await handleTaskComplete(
      {
        taskId: 't-test-empty',
        evidence: { type: 'test', output: '', passed: true },
        streamId: 'wf-test-empty',
      },
      tempDir,
      store,
    );

    expect(result.success).toBe(false);
    expect(result.error?.code).toBe('GATE_NOT_PASSED');
  });
});

