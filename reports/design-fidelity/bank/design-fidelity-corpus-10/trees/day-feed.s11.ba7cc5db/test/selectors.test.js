/** The tests of the new selectors of the activity feed. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { selectEventsByKind, selectFilter } from '../src/store/selectors.js';
import { createState } from '../src/store/state.js';

/** Returns a state with the events in the order given. */
function stateWith(events) {
  return createState({ now: '2026-05-06T12:00:00Z', activity: { status: 'ready', events } });
}

test('selectFilter returns a known kind', () => {
  assert.equal(selectFilter({ kind: 'alert' }), 'alert');
});

test('selectFilter returns all for a missing or unknown kind', () => {
  assert.equal(selectFilter(), 'all');
  assert.equal(selectFilter({}), 'all');
  assert.equal(selectFilter({ kind: 'bogus' }), 'all');
  assert.equal(selectFilter({ kind: 'all' }), 'all');
  assert.equal(selectFilter({ kind: 'toString' }), 'all');
});

test('selectEventsByKind groups events in stored order', () => {
  const events = [
    { id: 'a', kind: 'deploy', at: '2026-05-04T09:00:00Z', actor: 'x', title: 'A' },
    { id: 'b', kind: 'note', at: '2026-05-04T10:00:00Z', actor: 'x', title: 'B' },
    { id: 'c', kind: 'deploy', at: '2026-05-04T11:00:00Z', actor: 'x', title: 'C' },
  ];
  const groups = selectEventsByKind(stateWith(events));
  assert.deepEqual(groups.all.map((e) => e.id), ['a', 'b', 'c']);
  assert.deepEqual(groups.deploy.map((e) => e.id), ['a', 'c']);
  assert.deepEqual(groups.note.map((e) => e.id), ['b']);
  assert.deepEqual(groups.alert, []);
});

test('selectEventsByKind returns empty lists for an empty store', () => {
  const groups = selectEventsByKind(stateWith([]));
  assert.deepEqual(groups, { all: [], deploy: [], alert: [], note: [] });
});
