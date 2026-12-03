/** The suite of the section rules of the members screen. It checks data and no markup. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { emptyHeading, showBulkBar, showEmptyHeading, showMemberTable, showStatusBanner, statusBanner, visibleSections } from '../src/admin/members/model.js';

/** The person who looks at the screen. */
const OWNER = { id: 'm-1', role: 'owner' };

/** A small team. */
const TEAM = [
  { id: 'm-1', name: 'Dana Whitfield', email: 'dana@northwind.example', role: 'owner' },
  { id: 'm-4', name: 'Priya Raman', email: 'priya@northwind.example', role: 'member' },
];

/** Returns a state with the given changes. */
function stateOf(changes = {}) {
  return { viewer: OWNER, members: TEAM, query: '', selection: [], status: 'ready', ...changes };
}

test('a ready screen with no selection shows the table only', () => {
  assert.deepEqual(visibleSections(stateOf()), ['memberTable']);
});

test('a state with no selection, status or query shows the table only', () => {
  assert.deepEqual(visibleSections({ viewer: OWNER, members: TEAM }), ['memberTable']);
});

test('a selection adds the bulk bar before the table', () => {
  assert.deepEqual(visibleSections(stateOf({ selection: ['m-4'] })), ['bulkBar', 'memberTable']);
  assert.equal(showBulkBar(stateOf({ selection: ['zzz'] })), false);
});

test('loading and error show the banner and nothing else', () => {
  for (const status of ['loading', 'error']) {
    const state = stateOf({ status, selection: ['m-4'] });
    assert.deepEqual(visibleSections(state), ['statusBanner']);
    assert.deepEqual(statusBanner(state), { kind: status });
  }
  assert.equal(showStatusBanner(stateOf()), false);
});

test('a search with no match shows the empty heading with the query', () => {
  const state = stateOf({ query: '  zzz ', selection: ['m-4'] });
  assert.deepEqual(visibleSections(state), ['emptyHeading']);
  assert.deepEqual(emptyHeading(state), { kind: 'search', query: 'zzz' });
});

test('a team with no member shows the empty heading', () => {
  const state = stateOf({ members: [] });
  assert.deepEqual(visibleSections(state), ['emptyHeading']);
  assert.deepEqual(emptyHeading(state), { kind: 'none' });
  assert.equal(showMemberTable(state), false);
  assert.equal(showEmptyHeading(stateOf()), false);
});
