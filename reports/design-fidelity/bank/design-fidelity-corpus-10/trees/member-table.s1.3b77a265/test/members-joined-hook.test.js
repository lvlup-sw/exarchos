/** The suite of the Joined column hook. It checks that only the Joined cells carry the hook. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { renderMembersPage } from '../src/admin/members/page.js';

/** A small team. */
const TEAM = [
  { id: 'm-1', name: 'Dana Whitfield', email: 'dana@northwind.example', role: 'owner', lastActiveAt: '2026-03-10T11:40:00Z', joinedAt: '2024-01-15T09:00:00Z' },
  { id: 'm-4', name: 'Priya Raman', email: 'priya@northwind.example', role: 'member', lastActiveAt: null, joinedAt: '2025-01-20T10:00:00Z' },
];

test('the Joined head cell and the Joined body cells carry the hook and no other cell does', () => {
  const html = renderMembersPage({ viewer: { id: 'm-1', role: 'owner' }, members: TEAM, query: '', now: '2026-03-10T12:00:00Z' });
  const hooked = [...html.matchAll(/<(th|td)\b[^>]*data-col="joined"[^>]*>(.*?)<\/\1>/g)];
  assert.deepEqual(hooked.map((match) => match[1]), ['th', 'td', 'td']);
  assert.match(hooked[0][2], /Joined/);
  assert.match(hooked[1][2], /15 Jan 2024/);
  assert.match(hooked[2][2], /20 Jan 2025/);
  assert.equal(html.match(/data-col="joined"/g).length, 3);
});
