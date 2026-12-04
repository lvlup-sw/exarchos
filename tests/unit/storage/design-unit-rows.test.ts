/**
 * The design unit rows keep their order, and a commit writes them in its own transaction or not at all.
 * @oracle-sources: ../../../src/storage/sqlite/design-unit-rows.ts, literal authored rows
 */
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { EventStore } from '../../../src/events/store.js';
import { foldPreparedUnits } from '../../../src/projections/views/design-units/store.js';
import { EMPTY_DESIGN_UNIT_ROWS, type DesignUnitRowSet } from '../../../src/storage/sqlite/design-unit-rows.js';
import { makeTempDir, rmrfAsync } from '../../../tools/test-helpers/temp-dir.js';

const cleanup: (() => Promise<void> | void)[] = [];

afterEach(async () => {
  for (const close of cleanup.splice(0).reverse()) await close();
});

async function store(): Promise<EventStore> {
  const root = makeTempDir('design-unit-rows-');
  cleanup.push(() => rmrfAsync(root));
  const events = new EventStore(path.join(root, 'state'));
  await events.initialize();
  cleanup.push(() => events.close());
  return events;
}

const ROWS: DesignUnitRowSet = {
  units: [
    { reference: 'f#b@1', kind: 'task', unitId: 'b', designVersion: 1, title: 'B', digest: 'sha256:b', unit: '{"id":"b"}' },
    { reference: 'f#a@1', kind: 'requirement', unitId: 'a', designVersion: 1, title: 'A', digest: 'sha256:a', unit: '{"id":"a"}' },
  ],
  links: [{ kind: 'touches', from: 'f#b@1', to: 'z.ts' }, { kind: 'implements', from: 'f#b@1', to: 'f#a@1' }],
  states: [{ reference: 'f#b@1', state: 'approved', sequence: 3, eventType: 'workflow.prepared', timestamp: 't' }],
  results: [{ reference: 'f#b@1', sequence: 5, eventType: 'execution.settled', timestamp: 't2', result: '{"kind":"task"}' }],
  related: [
    { reference: 'f#b@1', sequence: 4, eventType: 'design.revised', timestamp: 't1b' },
    { reference: 'f#b@1', sequence: 4, eventType: 'deviation.decided', timestamp: 't1a' },
  ],
};

describe('design unit rows', () => {
  /** A replace and a read return the rows in the given order, per stream. */
  it('ReplaceThenRead_KeepsTheOrder_PerStream', async () => {
    const events = await store();
    events.replaceDesignUnits('f', ROWS);
    expect(events.readDesignUnits('f')).toEqual(ROWS);
    expect(events.readDesignUnits('other')).toEqual(EMPTY_DESIGN_UNIT_ROWS);
  });

  /** A fold that throws rolls back the events of its commit, so no row of the ledger exists without its units. */
  it('FoldThatThrows_RollsBackTheCommit', async () => {
    const events = await store();
    const commit = events.getAppender().decideOnce('op-1', 'digest-1', () => ({
      streamId: 'f', events: [{ type: 'state.patched', data: { patch: {} } }], result: 1,
      designUnits: () => { throw new Error('fold failed'); },
    }));
    await expect(commit).rejects.toThrow('fold failed');
    expect(await events.query('f')).toEqual([]);
    expect(events.readDesignUnits('f')).toEqual(EMPTY_DESIGN_UNIT_ROWS);
  });

  /** A fold receives the committed rows with their sequences, and its rows land with the events. */
  it('Fold_SeesTheCommittedRows_AndItsRowsLand', async () => {
    const events = await store();
    await events.getAppender().decideOnce('op-2', 'digest-2', () => ({
      streamId: 'f', events: [{ type: 'state.patched', data: { patch: {} } }], result: 1,
      designUnits: (current, committed) => ({ ...current, states: committed.map(row => ({
        reference: 'f#a@1', state: 'approved', sequence: row.sequence, eventType: row.type, timestamp: row.timestamp,
      })) }),
    }));
    const [row] = await events.query('f');
    expect(events.readDesignUnits('f').states).toEqual([{ reference: 'f#a@1', state: 'approved', sequence: row?.sequence,
      eventType: 'state.patched', timestamp: row?.timestamp }]);
  });
});

describe('prepared unit fold', () => {
  const unit = (id: string, title: string) => ({
    kind: 'section' as const, reference: `f#${id}@1`, feature: 'f', id, designVersion: 1, title, text: '', digest: `sha256:${'0'.repeat(64)}`,
  });
  const trigger = (sequence: number) => ({ sequence, type: 'workflow.prepared', timestamp: `t${sequence}` });

  /** A second pin of a unit takes the new content and links, keeps its position and adds no state. A new unit is approved by the new row. */
  it('SecondPin_ReplacesContent_KeepsState_AndApprovesNewUnits', () => {
    const first = foldPreparedUnits(EMPTY_DESIGN_UNIT_ROWS, trigger(4), { designVersion: 1, units: [unit('a', 'A'), unit('b', 'B')],
      links: [{ kind: 'touches', from: 'f#a@1', to: 'x.ts' }] });
    const second = foldPreparedUnits(first, trigger(9), { designVersion: 1, units: [unit('a', 'A2'), unit('c', 'C')],
      links: [{ kind: 'touches', from: 'f#a@1', to: 'y.ts' }] });
    expect(second.units.map(row => [row.reference, row.title])).toEqual([['f#a@1', 'A2'], ['f#b@1', 'B'], ['f#c@1', 'C']]);
    expect(second.links).toEqual([{ kind: 'touches', from: 'f#a@1', to: 'y.ts' }]);
    expect(second.states.map(state => [state.reference, state.sequence])).toEqual([['f#a@1', 4], ['f#b@1', 4], ['f#c@1', 9]]);
  });
});
