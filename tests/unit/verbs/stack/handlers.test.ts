import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as path from 'node:path';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { EventStore } from '../../../../src/events/store.js';
import { handleStackStatus } from '../../../../src/verbs/stack/tools.js';
import { resetMaterializerCache } from '../../../../src/projections/views/tools.js';
import { rmrfAsync } from '../../../../tools/test-helpers/temp-dir.js';

let tempDir: string;
let store: EventStore;

beforeEach(async () => {
  resetMaterializerCache();
  tempDir = await mkdtemp(path.join(tmpdir(), 'stack-tools-test-'));
  store = new EventStore(tempDir);
});

afterEach(async () => {
  resetMaterializerCache();
  await rmrfAsync(tempDir);
});

describe('handleStackStatus', () => {
  it('with positions returns stack state', async () => {
    await store.append('wf-001', {
      type: 'stack.position-filled',
      data: { position: 1, taskId: 't1', branch: 'feature/t1' },
    });
    await store.append('wf-001', {
      type: 'stack.position-filled',
      data: { position: 2, taskId: 't2', branch: 'feature/t2', prUrl: 'https://github.com/pr/1' },
    });

    const result = await handleStackStatus({ streamId: 'wf-001' }, tempDir, store);

    expect(result.success).toBe(true);
    expect(result.data).toBeDefined();
    const positions = result.data as Array<{ position: number; taskId: string; branch?: string; prUrl?: string }>;
    expect(positions).toHaveLength(2);
    expect(positions[0]).toEqual(
      expect.objectContaining({ position: 1, taskId: 't1', branch: 'feature/t1' }),
    );
    expect(positions[1]).toEqual(
      expect.objectContaining({ position: 2, taskId: 't2', branch: 'feature/t2', prUrl: 'https://github.com/pr/1' }),
    );
  });

  it('without streamId returns empty positions', async () => {
    const result = await handleStackStatus({}, tempDir, store);

    expect(result.success).toBe(true);
    expect(result.data).toEqual([]);
  });

  it('with non-existent stream returns empty positions', async () => {
    const result = await handleStackStatus({ streamId: 'non-existent' }, tempDir, store);

    expect(result.success).toBe(true);
    expect(result.data).toEqual([]);
  });

  it('filters only stack.position-filled events', async () => {
    await store.append('wf-001', {
      type: 'task.completed',
      data: { taskId: 't1' },
    });
    await store.append('wf-001', {
      type: 'stack.position-filled',
      data: { position: 1, taskId: 't1', branch: 'feature/t1' },
    });
    await store.append('wf-001', {
      type: 'task.assigned',
      data: { taskId: 't2', title: 'Task 2' },
    });

    const result = await handleStackStatus({ streamId: 'wf-001' }, tempDir, store);

    expect(result.success).toBe(true);
    const positions = result.data as Array<{ position: number; taskId: string }>;
    expect(positions).toHaveLength(1);
    expect(positions[0]).toEqual(
      expect.objectContaining({ position: 1, taskId: 't1' }),
    );
  });
});

describe('handleStackStatus error path', () => {
  /**
   * The stream id holds `!`, which is not a valid stream-id character. The
   * error from the read gives `STATUS_FAILED`.
   */
  it('when store.query() throws returns STATUS_FAILED', async () => {
    const result = await handleStackStatus(
      { streamId: 'INVALID_STREAM_ID!!' },
      tempDir,
      store,
    );

    expect(result.success).toBe(false);
    expect(result.error?.code).toBe('STATUS_FAILED');
    expect(result.error?.message).toBeDefined();
  });
});

describe('handleStackStatus pagination', () => {
  async function seedPositions(streamId: string, count: number): Promise<void> {
    for (let i = 1; i <= count; i++) {
      await store.append(streamId, {
        type: 'stack.position-filled',
        data: { position: i, taskId: `t${i}`, branch: `feature/t${i}` },
      });
    }
  }

  it('with limit returns subset of positions', async () => {
    await seedPositions('wf-paginate', 10);

    const result = await handleStackStatus(
      { streamId: 'wf-paginate', limit: 3 },
      tempDir,
      store,
    );

    expect(result.success).toBe(true);
    const positions = result.data as Array<{ position: number; taskId: string }>;
    expect(positions).toHaveLength(3);
    expect(positions[0].taskId).toBe('t1');
    expect(positions[1].taskId).toBe('t2');
    expect(positions[2].taskId).toBe('t3');
  });

  it('with offset and limit skips and returns correct positions', async () => {
    await seedPositions('wf-paginate-offset', 10);

    const result = await handleStackStatus(
      { streamId: 'wf-paginate-offset', offset: 5, limit: 3 },
      tempDir,
      store,
    );

    expect(result.success).toBe(true);
    const positions = result.data as Array<{ position: number; taskId: string }>;
    expect(positions).toHaveLength(3);
    expect(positions[0].taskId).toBe('t6');
    expect(positions[1].taskId).toBe('t7');
    expect(positions[2].taskId).toBe('t8');
  });

  it('without pagination params returns all positions', async () => {
    await seedPositions('wf-paginate-all', 10);

    const result = await handleStackStatus(
      { streamId: 'wf-paginate-all' },
      tempDir,
      store,
    );

    expect(result.success).toBe(true);
    const positions = result.data as Array<{ position: number; taskId: string }>;
    expect(positions).toHaveLength(10);
  });

  it('with offset beyond array length returns empty', async () => {
    await seedPositions('wf-paginate-beyond', 5);

    const result = await handleStackStatus(
      { streamId: 'wf-paginate-beyond', offset: 10 },
      tempDir,
      store,
    );

    expect(result.success).toBe(true);
    const positions = result.data as Array<{ position: number; taskId: string }>;
    expect(positions).toHaveLength(0);
  });

  it('with only offset returns remaining positions', async () => {
    await seedPositions('wf-paginate-offset-only', 5);

    const result = await handleStackStatus(
      { streamId: 'wf-paginate-offset-only', offset: 3 },
      tempDir,
      store,
    );

    expect(result.success).toBe(true);
    const positions = result.data as Array<{ position: number; taskId: string }>;
    expect(positions).toHaveLength(2);
    expect(positions[0].taskId).toBe('t4');
    expect(positions[1].taskId).toBe('t5');
  });
});

/**
 * These cases repeat cases of the `handleStackStatus` suite with other stream
 * ids. They check that the materializer path gives the expected positions.
 */
describe('handleStackStatus CQRS rewire', () => {
  it('handleStackStatus_AfterRewire_ReturnsCorrectPositions', async () => {
    await store.append('wf-rewire', {
      type: 'stack.position-filled',
      data: { position: 1, taskId: 't1', branch: 'feature/t1' },
    });
    await store.append('wf-rewire', {
      type: 'stack.position-filled',
      data: { position: 2, taskId: 't2', branch: 'feature/t2', prUrl: 'https://github.com/pr/2' },
    });

    const result = await handleStackStatus({ streamId: 'wf-rewire' }, tempDir, store);

    expect(result.success).toBe(true);
    const positions = result.data as Array<{ position: number; taskId: string; branch?: string; prUrl?: string }>;
    expect(positions).toHaveLength(2);
    expect(positions[0]).toEqual(
      expect.objectContaining({ position: 1, taskId: 't1', branch: 'feature/t1' }),
    );
    expect(positions[1]).toEqual(
      expect.objectContaining({ position: 2, taskId: 't2', branch: 'feature/t2', prUrl: 'https://github.com/pr/2' }),
    );
  });

  it('handleStackStatus_NoStreamId_ReturnsEmpty', async () => {
    const result = await handleStackStatus({}, tempDir, store);

    expect(result.success).toBe(true);
    expect(result.data).toEqual([]);
  });
});

