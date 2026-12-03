/** The suite of the visibility rules of the members screen. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { emptyHeading, showBulkBar, showEmptyHeading, showMemberTable, showStatusBanner, visibleSections } from '../src/admin/members/model.js';

const OWNER = { id: 'm-1', role: 'owner' };
const TEAM = [
  { id: 'm-1', name: 'Dana Whitfield', email: 'dana@northwind.example', role: 'owner', lastActiveAt: null, joinedAt: '2024-01-15T09:00:00Z' },
  { id: 'm-4', name: 'Priya Raman', email: 'priya@northwind.example', role: 'member', lastActiveAt: null, joinedAt: '2025-01-20T10:00:00Z' },
];

test('a state with no selection, status or time shows only the table', () => {
  assert.deepEqual(visibleSections({ viewer: OWNER, members: TEAM, query: '' }), ['memberTable']);
});

test('a selection adds the bulk bar before the table', () => {
  assert.deepEqual(visibleSections({ viewer: OWNER, members: TEAM, selection: ['m-4'] }), ['bulkBar', 'memberTable']);
  assert.equal(showBulkBar({ viewer: OWNER, members: TEAM, selection: ['m-404'] }), false);
});

test('loading and error show only the banner, whatever the selection', () => {
  for (const status of ['loading', 'error']) {
    const state = { viewer: OWNER, members: TEAM, selection: ['m-4'], status };
    assert.deepEqual(visibleSections(state), ['statusBanner']);
    assert.equal(showStatusBanner(state), true);
    assert.equal(showMemberTable(state), false);
  }
  assert.deepEqual(visibleSections({ viewer: OWNER, members: [], status: 'loading' }), ['statusBanner']);
});

test('a search with no match shows the trimmed query in the heading', () => {
  const state = { viewer: OWNER, members: TEAM, query: ' zzz ', selection: ['m-4'] };
  assert.deepEqual(emptyHeading(state), { kind: 'search', query: 'zzz' });
  assert.deepEqual(visibleSections(state), ['emptyHeading']);
});

test('a ready screen with no member shows the none heading', () => {
  const state = { viewer: OWNER, members: [], query: '   ' };
  assert.deepEqual(emptyHeading(state), { kind: 'none', query: '' });
  assert.equal(showEmptyHeading(state), true);
  assert.deepEqual(visibleSections(state), ['emptyHeading']);
});
