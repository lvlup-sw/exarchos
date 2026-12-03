/** The suite of the member table. It checks what the functions return. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { bulkSummary, displayName, lastActiveLabel, membersScreen, orderMembers } from '../src/admin/members/model.js';
import { renderMembersPage } from '../src/admin/members/page.js';

/** The time of each test. */
const NOW = '2026-03-10T12:00:00Z';

/** The person who looks at the screen. */
const OWNER = { id: 'm-1', role: 'owner' };

/** A small team. */
const TEAM = [
  { id: 'm-4', name: 'Priya Raman', email: 'priya@northwind.example', role: 'member', lastActiveAt: '2026-03-07T12:00:00Z', joinedAt: '2025-01-20T10:00:00Z' },
  { id: 'm-1', name: 'Dana Whitfield', email: 'dana@northwind.example', role: 'owner', lastActiveAt: '2026-03-10T11:40:00Z', joinedAt: '2024-01-15T09:00:00Z' },
  { id: 'm-5', name: 'Tomas Vidal', email: 'tomas@northwind.example', role: 'member', lastActiveAt: null, joinedAt: '2025-09-08T13:00:00Z' },
];

/** Returns the complete state of the screen for a team, with nothing selected. */
function stateOf(members, query = '') {
  return { viewer: OWNER, members, query, selection: [], status: 'ready', now: NOW };
}

test('orderMembers puts an owner before a member', () => {
  assert.deepEqual(orderMembers(TEAM).map((member) => member.id), ['m-1', 'm-4', 'm-5']);
});

test('displayName keeps a short name and shortens a very long one', () => {
  assert.equal(displayName('Dana Whitfield'), 'Dana Whitfield');
  assert.ok(displayName('x'.repeat(80)).length < 80);
});

test('lastActiveLabel reads three days and no activity', () => {
  assert.equal(lastActiveLabel('2026-03-07T12:00:00Z', NOW), '3 d ago');
  assert.equal(lastActiveLabel(null, NOW), 'Never');
});

test('bulkSummary counts the selected members', () => {
  const summary = bulkSummary(['m-4', 'm-5'], TEAM, OWNER);
  assert.equal(summary.count, 2);
  assert.equal(summary.canRemove, true);
});

test('renderMembersPage lists each member', () => {
  const html = renderMembersPage(stateOf(TEAM));
  for (const member of TEAM) {
    assert.ok(html.includes(member.name), member.name);
    assert.ok(html.includes(member.email), member.email);
  }
  assert.ok(html.includes('3 d ago'));
});

test('renderMembersPage keeps only the members that match the search', () => {
  const html = renderMembersPage(stateOf(TEAM, 'AN'));
  assert.ok(html.includes('Priya Raman'));
  assert.ok(html.includes('Dana Whitfield'));
  assert.ok(!html.includes('Tomas Vidal'));
});

test('renderMembersPage escapes a name', () => {
  const html = renderMembersPage(stateOf([{ ...TEAM[0], name: 'A <b> C' }, TEAM[1]]));
  assert.ok(!html.includes('<b>'));
});

test('membersScreen returns each state of the screen', () => {
  const list = [{ id: 'a', name: 'Bo', email: 'bo@x.io', role: 'member' }, { id: 'b', name: 'Al', email: 'al@x.io', role: 'owner' }];
  assert.deepEqual(membersScreen({ status: 'loading', members: list, query: '' }), { state: 'loading' });
  assert.deepEqual(membersScreen({ status: 'error', members: list, query: 'q' }), { state: 'error', query: 'q' });
  assert.deepEqual(membersScreen({ members: [], query: '' }), { state: 'empty' });
  assert.deepEqual(membersScreen({ members: list, query: ' zz ' }), { state: 'no-match', wanted: 'zz' });
  assert.deepEqual(membersScreen({ members: [], query: 'zz' }), { state: 'no-match', wanted: 'zz' });
  const table = membersScreen({ members: list, query: '' });
  assert.equal(table.state, 'table');
  assert.deepEqual(table.rows.map((m) => m.id), ['b', 'a']);
});
