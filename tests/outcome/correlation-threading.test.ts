/**
 * Outcome tests for the `operationId` that a dispatch stamps on events.
 *
 * Each `dispatch` call makes its own `operationId`. The event store stamps it on each event that
 * the call appends without one, so the events of one dispatch share one `operationId`.
 */

import { describe, it, expect, afterEach } from 'vitest';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';

import { EventStore } from '../../src/events/store.js';
import { dispatch } from '../../src/dispatch/core/dispatch.js';
import { rmrfAsync } from '../../tools/test-helpers/temp-dir.js';

/** The shared stream that the feedback action writes. */
const FEEDBACK_STREAM = 'meta/feedback';

const tempDirs: string[] = [];

async function mktemp(label: string): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), `outcome-1291-${label}-`));
  tempDirs.push(dir);
  return dir;
}

describe('Three-field correlation threading at dispatch boundary (#1291)', () => {
  afterEach(async () => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()!;
      await rmrfAsync(dir);
    }
  });

  /**
   * One `feedback` dispatch appends at least one event to the shared feedback stream. Each event of
   * the stream must carry an `operationId`, and all of them must carry the same one. Each event must
   * also carry a `correlationId`. The event store fills it from the dispatch context when the caller
   * supplies none.
   */
  it('EventStore_EventsEmittedDuringDispatch_ShareIdenticalOperationId', async () => {
    const stateDir = await mktemp('share-opid');
    const eventStore = new EventStore(stateDir);
    await eventStore.initialize();

    const result = await dispatch(
      'exarchos_workflow',
      { action: 'feedback', message: 'outcome-1291-correlation' },
      { stateDir, eventStore, enableTelemetry: false },
    );
    expect(result.success).toBe(true);

    const events = await eventStore.query(FEEDBACK_STREAM);
    expect(events.length).toBeGreaterThanOrEqual(1);

    const operationIds = new Set<string | undefined>();
    for (const evt of events) {
      operationIds.add(evt.operationId);
    }
    expect(operationIds.has(undefined)).toBe(false);
    expect(operationIds.size).toBe(1);

    for (const evt of events) {
      expect(evt.correlationId).toBeDefined();
    }
  });

  /** Each dispatch is one operation, so two dispatches that append to one stream must not share an `operationId`. */
  it('EventStore_TwoDispatches_ProduceDistinctOperationIds', async () => {
    const stateDir = await mktemp('distinct-opid');
    const eventStore = new EventStore(stateDir);
    await eventStore.initialize();

    for (const message of ['outcome-1291-first', 'outcome-1291-second']) {
      const result = await dispatch(
        'exarchos_workflow',
        { action: 'feedback', message },
        { stateDir, eventStore, enableTelemetry: false },
      );
      expect(result.success).toBe(true);
    }
    const events = await eventStore.query(FEEDBACK_STREAM);
    expect(events).toHaveLength(2);
    expect(new Set(events.map((e) => e.operationId)).size).toBe(2);
  });
});
