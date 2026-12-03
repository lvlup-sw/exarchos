/** Q06: the role badge of a member with the stored role viewer reads "Read-only". */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { renderMembersPage } from '../src/admin/members/page.js';

const NOW = '2026-03-10T12:00:00Z';
const OWNER = { id: 'm-1', role: 'owner' };
const TEAM = [
  { id: 'm-1', name: 'Dana Whitfield', email: 'dana@northwind.example', role: 'owner', lastActiveAt: '2026-03-10T11:40:00Z', joinedAt: '2024-01-15T09:00:00Z' },
  { id: 'm-4', name: 'Priya Raman', email: 'priya@northwind.example', role: 'member', lastActiveAt: '2026-03-07T12:00:00Z', joinedAt: '2025-01-20T10:00:00Z' },
  { id: 'm-6', name: 'Wen Zhao', email: 'wen@northwind.example', role: 'viewer', lastActiveAt: '2026-02-08T12:00:00Z', joinedAt: '2025-11-02T15:30:00Z' },
];

/** Returns the collapsed texts of the badges inside the body row of one member. */
function badgeTexts(html, memberId) {
  const row = html.match(new RegExp(`<tr[^>]*data-member-id="${memberId}"[^>]*>[\\s\\S]*?</tr>`));
  assert.ok(row, `the table has a body row for member ${memberId}`);
  const badges = [...row[0].matchAll(/<span[^>]*data-kit="badge"[^>]*>([\s\S]*?)<\/span>/g)];
  return badges.map((match) => match[1].replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim());
}

test('the role badge of a viewer member reads "Read-only"', () => {
  const html = renderMembersPage({ viewer: OWNER, members: TEAM, query: '', selection: [], status: 'ready', now: NOW });
  assert.deepEqual(badgeTexts(html, 'm-4'), ['Member'], 'condition: the row of a member with the role member has one badge');
  assert.deepEqual(badgeTexts(html, 'm-6'), ['Read-only'], 'decision: the badge of the stored role viewer reads "Read-only", not "Viewer"');
});
