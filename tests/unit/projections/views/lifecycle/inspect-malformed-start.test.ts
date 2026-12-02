// @oracle-sources: raw start rows appended to a real SQLite store, the fold of the guard input, the state file on disk
/** A cold read of a malformed start row refuses with the validation cause and writes no state file. A valid start row reads. */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { deriveLocalOperatorIdentity } from '../../../../../src/dispatch/caller-identity.js';
import { dispatch } from '../../../../../src/dispatch/core/dispatch.js';
import { EventStore } from '../../../../../src/events/store.js';
import { foldWorkflowState } from '../../../../../src/projections/guard-input/fold.js';
import { makeTempDir, rmrfAsync } from '../../../../../tools/test-helpers/temp-dir.js';

const START = 'workflow.started';
const cleanup: (() => void | Promise<void>)[] = [];
afterEach(async () => {
  for (const dispose of cleanup.splice(0).reverse()) await dispose();
});

/** A fresh store in a scratch state directory that the teardown removes. */
async function scratchStore() {
  const dir = makeTempDir('inspect-malformed-');
  cleanup.push(() => rmrfAsync(dir));
  const store = new EventStore(dir);
  await store.initialize();
  cleanup.push(() => store.close());
  return store;
}

/** A dispatcher of registered actions as the local operator of the store. */
function caller(store: EventStore) {
  const context = { eventStore: store, stateDir: store.dir, enableTelemetry: false, callerIdentity: deriveLocalOperatorIdentity(store.dir) };
  return (tool: string, action: string, args: Record<string, unknown>) => dispatch(tool, { action, ...args }, context);
}

/** The path of the state file of a stream. */
function statePath(store: EventStore, stream: string) {
  return path.join(store.dir, `${stream}.state.json`);
}

/** Append one start row with the given data and no validation. */
async function rawStart(store: EventStore, stream: string, data?: Record<string, unknown>) {
  const result = await store.getAppender().appendUnkeyed(stream, [{ type: START, schemaVersion: '1.1', data }]);
  expect(result).toMatchObject({ ok: true, kind: 'committed' });
}

describe('cold reads of a start row', () => {
  /** Each malformed start row fails the fold, and inspect refuses with EVENT_STORE_ERROR and the same cause. */
  it('Replay_MalformedV11_ColdReadersAndRecoveryRefuse', async () => {
    const store = await scratchStore();
    const call = caller(store);
    const valid = 'valid-start-recovery';
    await rawStart(store, valid, { featureId: valid, workflowType: 'feature', initialPhase: 'delegate' });
    expect(await call('remit_view', 'inspect', { featureId: valid })).toMatchObject({
      success: true, data: { state: { phase: 'delegate' } },
    });
    const malformed = [undefined, {}, { initialPhase: '' }, { initialPhase: 1 }, { initialPhase: null }, { initialPhase: {} }];
    for (const [i, extra] of malformed.entries()) {
      const stream = `malformed-start-${i}`;
      await rawStart(store, stream, extra === undefined ? undefined : { featureId: stream, workflowType: 'feature', ...extra });
      const rows = await store.query(stream);
      expect(rows).toHaveLength(1);
      expect(rows[0]?.schemaVersion).toBe('1.1');
      const validation = extra === undefined ? 'expected object' : 'initialPhase';
      expect(() => foldWorkflowState(rows)).toThrow(validation);
      const view = await call('remit_view', 'inspect', { featureId: stream });
      expect(view).toMatchObject({ success: false, error: { code: 'EVENT_STORE_ERROR', message: expect.stringContaining(validation) } });
      await expect(readFile(statePath(store, stream))).rejects.toMatchObject({ code: 'ENOENT' });
    }
  }, 30_000);
});
