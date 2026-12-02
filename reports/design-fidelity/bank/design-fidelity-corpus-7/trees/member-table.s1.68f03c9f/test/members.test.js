/** The suite of the member table. It checks what the functions return. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { bulkSummary, displayName, lastActiveLabel, orderMembers } from '../src/admin/members/model.js';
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

/** A larger team in the order of the store, with each role and one pair that shares a role and a name. */
const FULL_TEAM = [
  ...TEAM,
  { id: 'm-6', name: 'Wen Zhao', email: 'wen@northwind.example', role: 'viewer', lastActiveAt: '2026-02-08T12:00:00Z', joinedAt: '2025-11-02T15:30:00Z' },
  { id: 'm-3', name: 'bea Lindqvist', email: 'bea@northwind.example', role: 'admin', lastActiveAt: '2026-03-10T09:00:00Z', joinedAt: '2024-06-12T08:00:00Z' },
  { id: 'm-2', name: 'Omar Haddad', email: 'Omar.Haddad@northwind.example', role: 'owner', lastActiveAt: '2026-03-09T08:00:00Z', joinedAt: '2024-02-01T11:00:00Z' },
  { id: 'm-7', name: 'priya raman', email: 'p.raman@northwind.example', role: 'member', lastActiveAt: null, joinedAt: '2025-10-01T13:00:00Z' },
];

/** Returns the opening tag of the row of one member. */
function rowTag(html, id) {
  return html.match(new RegExp(`<tr[^>]*data-member-id="${id}"[^>]*>`))[0];
}

/** Returns the button of the bulk bar that has the given value. */
function bulkButton(html, value) {
  return html.match(new RegExp(`<button[^>]*name="bulk" value="${value}"[^>]*>[^<]*</button>`))[0];
}

test('orderMembers orders by role, then by name with no regard to case, then by address', () => {
  assert.deepEqual(orderMembers(FULL_TEAM).map((member) => member.id), ['m-1', 'm-2', 'm-3', 'm-7', 'm-4', 'm-5', 'm-6']);
  assert.deepEqual(FULL_TEAM.map((member) => member.id), ['m-4', 'm-1', 'm-5', 'm-6', 'm-3', 'm-2', 'm-7']);
});

test('displayName shortens only a name of more than 28 characters', () => {
  assert.equal(displayName('x'.repeat(28)), 'x'.repeat(28));
  assert.equal(displayName('x'.repeat(29)), `${'x'.repeat(27)}…`);
});

test('lastActiveLabel rounds down to whole hours and whole days', () => {
  assert.equal(lastActiveLabel('2026-03-10T11:00:01Z', NOW), 'Active now');
  assert.equal(lastActiveLabel('2026-03-10T11:00:00Z', NOW), '1 h ago');
  assert.equal(lastActiveLabel('2026-03-09T12:00:01Z', NOW), '23 h ago');
  assert.equal(lastActiveLabel('2026-03-09T12:00:00Z', NOW), '1 d ago');
  assert.equal(lastActiveLabel('2026-02-08T12:00:00Z', NOW), '30 d ago');
});

test('bulkSummary counts only the members of the list and reads the permissions of each one', () => {
  assert.deepEqual(bulkSummary(['m-4', 'm-99'], FULL_TEAM, OWNER), { count: 1, label: '1 member selected', canChangeRole: true, canRemove: true });
  assert.deepEqual(bulkSummary(['m-2', 'm-4'], FULL_TEAM, OWNER), { count: 2, label: '2 members selected', canChangeRole: true, canRemove: false });
  assert.deepEqual(bulkSummary(['m-4', 'm-3'], FULL_TEAM, { id: 'm-3', role: 'admin' }), { count: 2, label: '2 members selected', canChangeRole: false, canRemove: false });
  assert.deepEqual(bulkSummary([], FULL_TEAM, OWNER), { count: 0, label: '0 members selected', canChangeRole: false, canRemove: false });
});

test('renderMembersPage shows the ready table for a state with no selection, no status and no time', () => {
  const html = renderMembersPage({ viewer: OWNER, members: FULL_TEAM, query: '' });
  assert.ok(html.includes('id="members-table"'));
  assert.ok(!html.includes('aria-selected'));
  assert.ok(!html.includes('role="toolbar"'));
  assert.ok(!html.includes('role="status"') && !html.includes('role="alert"') && !html.includes('<h2'));
});

test('renderMembersPage shows the five columns, the role badges and the rows in the order of the table', () => {
  const html = renderMembersPage(stateOf(FULL_TEAM));
  assert.deepEqual([...html.matchAll(/data-col="([^"]+)"/g)].map((match) => match[1]), ['select', 'member', 'role', 'lastActive', 'joined']);
  assert.ok(html.includes('aria-label="Select all members"'));
  assert.deepEqual([...html.matchAll(/data-member-id="([^"]+)"/g)].map((match) => match[1]), ['m-1', 'm-2', 'm-3', 'm-7', 'm-4', 'm-5', 'm-6']);
  assert.deepEqual([...html.matchAll(/data-tone="([^"]+)">([^<]+)</g)].map((match) => `${match[1]}:${match[2]}`), ['highlight:Owner', 'highlight:Owner', 'neutral:Admin', 'neutral:Member', 'neutral:Member', 'neutral:Member', 'neutral:Read-only']);
  assert.ok(html.includes('Omar.Haddad@northwind.example'));
  assert.ok(!html.includes('legacy-table') && !html.includes(' style='));
});

test('renderMembersPage marks the selected rows and shows the bulk bar with the actions of the viewer', () => {
  const html = renderMembersPage({ ...stateOf(FULL_TEAM), selection: ['m-2', 'm-4', 'm-99'] });
  assert.ok(rowTag(html, 'm-2').includes('aria-selected="true"') && rowTag(html, 'm-4').includes('aria-selected="true"'));
  assert.equal(html.split('aria-selected="true"').length - 1, 2);
  assert.equal(html.split(' checked').length - 1, 2);
  assert.ok(html.includes('role="toolbar" aria-label="Bulk actions"'));
  assert.ok(html.includes('2 members selected'));
  assert.ok(html.indexOf('value="role"') < html.indexOf('value="remove"'));
  assert.ok(!bulkButton(html, 'role').includes('disabled') && bulkButton(html, 'role').includes('Change role'));
  assert.ok(bulkButton(html, 'remove').includes('disabled') && bulkButton(html, 'remove').includes('data-kind="danger"'));
});

test('renderMembersPage shows a banner in the place of the table while the list loads or after an error', () => {
  const loading = renderMembersPage({ ...stateOf(FULL_TEAM), status: 'loading' });
  assert.ok(loading.includes('role="status"') && loading.includes('Loading members…') && !loading.includes('<table'));
  const failed = renderMembersPage({ ...stateOf(FULL_TEAM), status: 'error' });
  assert.ok(failed.includes('role="alert"') && failed.includes('Members could not be loaded.') && failed.includes('>Try again</button>') && !failed.includes('<table'));
});

test('renderMembersPage shows a heading in the place of the table when no member matches', () => {
  const searched = renderMembersPage(stateOf(FULL_TEAM, 'zzz'));
  assert.ok(searched.includes('>No members match “zzz”</h2>') && !searched.includes('<table'));
  assert.ok(renderMembersPage(stateOf([])).includes('>No members yet</h2>'));
  assert.ok(!renderMembersPage(stateOf(FULL_TEAM, 'wen')).includes('<h2'));
});
