/**
 * A read returns the stored event.
 * The store does not rewrite the event on the way out.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EventStore } from '../../../src/events/store.js';
import { rmrfAsync } from '../../../tools/test-helpers/temp-dir.js';

describe('EventStore read returns the stored event', () => {
  let tempDir: string;
  let store: EventStore;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'remit-read-'));
    store = new EventStore(tempDir);
    await store.initialize();
  });

  afterEach(async () => {
    await rmrfAsync(tempDir);
  });

  /** The queried row has the appended type and no added field. */
  it('Query_ReturnsTheStoredEvent', async () => {
    await store.append('feat-x', { type: 'workflow.started', data: { featureId: 'feat-x' } });

    const events = await store.query('feat-x');

    expect(events).toHaveLength(1);
    expect(events[0]?.type).toBe('workflow.started');
    expect(events[0]).not.toHaveProperty('_seamApplied');
  });
});
