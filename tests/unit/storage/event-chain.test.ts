/**
 * The event ledger chains each row hash to the row before it in its stream.
 * Every append path writes the chain inside its transaction, and a trigger refuses an update.
 * An update made with the trigger dropped shows as a break at that sequence.
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Database } from 'bun:sqlite';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { EventStore } from '../../../src/events/store.js';
import { firstChainBreak } from '../../../src/lifecycle/receipt.js';
import { STORE_DB_FILENAME } from '../../../src/utils/paths.js';
import { computeRowHash, GENESIS_ROW_HASH } from '../../../src/utils/row-hash.js';
import { rmrfAsync } from '../../../tools/test-helpers/temp-dir.js';

let dir: string;
let store: EventStore;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'event-chain-'));
  store = new EventStore(dir);
});

afterEach(async () => {
  store.close();
  await rmrfAsync(dir);
});

/** The stored chain of one stream through the store read backend. */
function chainOf(streamId: string): { sequence: number; payload: string; rowHash: string }[] {
  const backend = store.getReadBackend();
  if (backend.readEventChain === undefined) throw new Error('The SQLite backend reads no chain.');
  return backend.readEventChain(streamId);
}

describe('event ledger hash chain', () => {
  /** Single, keyed and batch appends all extend one chain per stream from the genesis hash. */
  it('EveryAppendPath_ExtendsOneChainPerStream', async () => {
    await store.append('alpha', { type: 'task.assigned', data: { i: 0 } });
    await store.append('alpha', { type: 'task.assigned', data: { i: 1 } }, { idempotencyKey: 'k1' });
    await store.batchAppend('alpha', [{ type: 'task.assigned', data: { i: 2 } }, { type: 'task.assigned', data: { i: 3 } }]);
    await store.append('beta', { type: 'task.assigned', data: { i: 0 } });

    const alpha = chainOf('alpha');
    const beta = chainOf('beta');
    expect(alpha.map((row) => row.sequence)).toEqual([1, 2, 3, 4]);
    expect(firstChainBreak(alpha)).toBeUndefined();
    expect(firstChainBreak(beta)).toBeUndefined();
    expect(alpha[0]?.rowHash).toBe(computeRowHash(GENESIS_ROW_HASH, alpha[0]?.payload ?? ''));
    expect(beta[0]?.rowHash).toBe(computeRowHash(GENESIS_ROW_HASH, beta[0]?.payload ?? ''));
  });

  /** Key order in the payload text does not change the hash, because the hash input is canonical JSON. */
  it('RowHash_IgnoresPayloadKeyOrder', () => {
    expect(computeRowHash(GENESIS_ROW_HASH, '{"b":1,"a":{"d":2,"c":3}}'))
      .toBe(computeRowHash(GENESIS_ROW_HASH, '{"a":{"c":3,"d":2},"b":1}'));
  });

  /** The update trigger refuses a change, and a change made without it breaks the chain at that row. */
  it('UpdatedRow_IsRefused_AndAForcedUpdateBreaksTheChain', async () => {
    await store.batchAppend('alpha', [
      { type: 'task.assigned', data: { i: 0 } },
      { type: 'task.assigned', data: { i: 1 } },
      { type: 'task.assigned', data: { i: 2 } },
    ]);
    store.close();

    const db = new Database(path.join(dir, STORE_DB_FILENAME));
    try {
      expect(() => db.exec("UPDATE events SET payload = replace(payload, '\"i\":1', '\"i\":9') WHERE sequence = 2"))
        .toThrow(/immutable/);
      db.exec('DROP TRIGGER refuse_event_update');
      db.exec("UPDATE events SET payload = replace(payload, '\"i\":1', '\"i\":9') WHERE sequence = 2");
    } finally {
      db.close();
    }

    store = new EventStore(dir);
    expect(firstChainBreak(chainOf('alpha'))).toBe(2);
  });
});
