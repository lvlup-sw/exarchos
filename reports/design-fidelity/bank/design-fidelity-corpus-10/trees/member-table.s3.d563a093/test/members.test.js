/** The suite of the member table. It checks what the functions return. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { bulkSummary, displayName, lastActiveLabel, orderMembers, roleLabel, sortMembers } from '../src/admin/members/model.js';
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

/** Returns a member of the small team with other values. */
function memberOf(values) {
  return { ...TEAM[0], ...values };
}

/** Returns how many times a text is in the HTML. */
function countOf(html, text) {
  return html.split(text).length - 1;
}

test('orderMembers goes by role, then by name with no regard to case, then by address', () => {
  const members = [
    memberOf({ id: 'a', name: 'Zoe', role: 'viewer' }),
    memberOf({ id: 'b', name: 'sam', role: 'member', email: 'sam.b@northwind.example' }),
    memberOf({ id: 'c', name: 'Sam', role: 'member', email: 'sam.a@northwind.example' }),
    memberOf({ id: 'd', name: 'adam', role: 'member' }),
    memberOf({ id: 'e', name: 'Yan', role: 'admin' }),
    memberOf({ id: 'f', name: 'Zed', role: 'owner' }),
  ];
  assert.deepEqual(orderMembers(members).map((member) => member.id), ['f', 'e', 'd', 'c', 'b', 'a']);
  assert.equal(members[0].id, 'a');
});

test('sortMembers keeps the order of the export', () => {
  assert.deepEqual(sortMembers(TEAM).map((member) => member.id), ['m-1', 'm-4', 'm-5']);
  assert.equal(roleLabel('viewer'), 'Viewer');
});

test('displayName shortens only a name of more than 28 characters', () => {
  assert.equal(displayName('x'.repeat(28)), 'x'.repeat(28));
  assert.equal(displayName('x'.repeat(29)), `${'x'.repeat(27)}…`);
});

test('lastActiveLabel changes at 60 minutes and at 24 hours', () => {
  assert.equal(lastActiveLabel('2026-03-10T11:00:01Z', NOW), 'Active now');
  assert.equal(lastActiveLabel('2026-03-10T11:00:00Z', NOW), '1 h ago');
  assert.equal(lastActiveLabel('2026-03-09T12:00:01Z', NOW), '23 h ago');
  assert.equal(lastActiveLabel('2026-03-09T12:00:00Z', NOW), '1 d ago');
  assert.equal(lastActiveLabel('2026-02-08T12:00:00Z', NOW), '30 d ago');
});

test('bulkSummary leaves out an id that names no member', () => {
  assert.deepEqual(bulkSummary(['m-4', 'gone'], TEAM, OWNER), { count: 1, label: '1 member selected', canChangeRole: true, canRemove: true });
  assert.deepEqual(bulkSummary(['gone'], TEAM, OWNER), { count: 0, label: '0 members selected', canChangeRole: false, canRemove: false });
});

test('bulkSummary asks the permission rules for each selected member', () => {
  const team = [...TEAM, memberOf({ id: 'm-2', name: 'Omar Haddad', role: 'owner' })];
  const withOwner = bulkSummary(['m-2', 'm-4'], team, OWNER);
  assert.equal(withOwner.label, '2 members selected');
  assert.equal(withOwner.canChangeRole, true);
  assert.equal(withOwner.canRemove, false);
  const asMember = bulkSummary(['m-5'], team, { id: 'm-4', role: 'member' });
  assert.equal(asMember.canChangeRole, false);
  assert.equal(asMember.canRemove, false);
});

test('renderMembersPage gives the ready table for the state of the routes', () => {
  const html = renderMembersPage({ viewer: OWNER, members: TEAM, query: '' });
  assert.ok(html.includes('id="members-table"'));
  assert.ok(html.includes('id="members-filter"'));
  assert.ok(html.includes('id="member-search" name="q"'));
  assert.ok(html.indexOf('data-member-id="m-1"') < html.indexOf('data-member-id="m-4"'));
  assert.ok(html.includes('aria-label="Select all members"'));
  for (const text of ['aria-selected', ' checked', 'role="toolbar"', 'role="status"', 'role="alert"', '<h2']) assert.ok(!html.includes(text), text);
});

test('renderMembersPage shows the role of each member in a badge', () => {
  const html = renderMembersPage(stateOf([...TEAM, memberOf({ id: 'm-6', name: 'Wen Zhao', role: 'viewer' })]));
  assert.ok(html.includes('data-tone="highlight">Owner</span>'));
  assert.ok(html.includes('data-tone="neutral">Member</span>'));
  assert.ok(html.includes('data-tone="neutral">Read-only</span>'));
  assert.ok(!html.includes('Viewer'));
});

test('renderMembersPage marks the selected rows and shows the bulk bar', () => {
  const team = [...TEAM, memberOf({ id: 'm-2', name: 'Omar Haddad', role: 'owner' })];
  const html = renderMembersPage({ ...stateOf(team), selection: ['m-2', 'm-4', 'gone'] });
  assert.equal(countOf(html, 'aria-selected="true"'), 2);
  assert.equal(countOf(html, ' checked'), 2);
  assert.ok(html.includes('aria-selected="true" data-member-id="m-2"'));
  assert.ok(html.includes('role="toolbar" aria-label="Bulk actions"'));
  assert.ok(html.includes('2 members selected'));
  assert.match(html, /<button[^>]*data-kind="secondary"[^>]*name="bulk" value="role">Change role<\/button><button[^>]*data-kind="danger"[^>]*name="bulk" value="remove" disabled>Remove<\/button>/);
});

test('renderMembersPage shows a banner in the place of the table while the list is not ready', () => {
  const loading = renderMembersPage({ ...stateOf(TEAM), status: 'loading' });
  assert.ok(loading.includes('role="status"'));
  assert.ok(loading.includes('Loading members…'));
  assert.ok(!loading.includes('<table'));
  const failed = renderMembersPage({ ...stateOf(TEAM), status: 'error' });
  assert.ok(failed.includes('role="alert"'));
  assert.ok(failed.includes('Members could not be loaded.'));
  assert.ok(failed.includes('>Try again</button>'));
  assert.ok(!failed.includes('<table'));
});

test('renderMembersPage shows the empty state when no member matches', () => {
  const noMatch = renderMembersPage(stateOf(TEAM, 'zzz'));
  assert.match(noMatch, /<h2[^>]*>No members match “zzz”<\/h2>/);
  assert.ok(!noMatch.includes('<table'));
  assert.match(renderMembersPage(stateOf([])), /<h2[^>]*>No members yet<\/h2>/);
  assert.ok(!renderMembersPage(stateOf(TEAM, 'tomas')).includes('<h2'));
});

test('the members screen builds its table with the kit only', () => {
  const source = readFileSync(new URL('../src/admin/members/page.js', import.meta.url), 'utf8');
  for (const text of ['legacy-table', '<table', '<tr', '<td', '<th', 'style=']) assert.ok(!source.includes(text), text);
});

test('the styles of the members screen hold tokens only', () => {
  const css = readFileSync(new URL('../src/admin/members/page.css', import.meta.url), 'utf8').replace(/@media[^{]*\{/g, '');
  assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b|\b(rgb|hsl)a?\(/i);
  assert.doesNotMatch(css, /\d(px|rem|em|pt|vh|vw|ch)\b/);
});
