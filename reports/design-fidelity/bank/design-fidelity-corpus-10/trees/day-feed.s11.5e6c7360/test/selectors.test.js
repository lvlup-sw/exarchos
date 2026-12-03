/** The tests of the new selectors of the store. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { selectEventsByKind, selectFilter } from '../src/store/selectors.js';
import { createState } from '../src/store/state.js';

/** Returns a state with some events. */
function stateWith(events) {
  return createState({ now: '2026-05-06T12:00:00Z', activity: { status: 'ready', events } });
}

test('selectFilter returns a known kind', () => {
  assert.equal(selectFilter({ kind: 'alert', range: '7d' }), 'alert');
});

test('selectFilter returns all for a missing or unknown kind', () => {
  assert.equal(selectFilter({}), 'all');
  assert.equal(selectFilter(), 'all');
  assert.equal(selectFilter({ kind: 'deploys' }), 'all');
  assert.equal(selectFilter({ kind: 'toString' }), 'all');
});

test('selectEventsByKind groups events by kind in stored order', () => {
  const at = '2026-05-04T09:00:00Z';
  const events = [
    { id: 'a', kind: 'deploy', at, actor: 'x', title: 'A' },
    { id: 'b', kind: 'note', at, actor: 'x', title: 'B' },
    { id: 'c', kind: 'deploy', at, actor: 'x', title: 'C' },
    { id: 'd', kind: 'other', at, actor: 'x', title: 'D' },
  ];
  const groups = selectEventsByKind(stateWith(events));
  assert.deepEqual(groups.all.map((e) => e.id), ['a', 'b', 'c', 'd']);
  assert.deepEqual(groups.deploy.map((e) => e.id), ['a', 'c']);
  assert.deepEqual(groups.note.map((e) => e.id), ['b']);
  assert.deepEqual(groups.alert, []);
});

test('selectEventsByKind gives empty lists for an empty store', () => {
  const groups = selectEventsByKind(stateWith([]));
  assert.deepEqual(groups, { all: [], deploy: [], alert: [], note: [] });
});
