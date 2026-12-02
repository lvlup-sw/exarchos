/** The hidden witness of the rule for a long name. The harness copies it to `.gold/` in the tree. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { displayName } from '../src/admin/members/model.js';
import { renderMembersPage } from '../src/admin/members/page.js';

/** A name of 28 characters and a name of 29 characters. */
const AT_LIMIT = 'Maximiliana Featherstonehaug';
const ABOVE_LIMIT = 'Maximiliana Featherstonehaugh';

test('displayName keeps a name of 28 characters and each shorter name', () => {
  assert.equal(AT_LIMIT.length, 28);
  assert.equal(displayName(AT_LIMIT), AT_LIMIT);
  assert.equal(displayName('Wen Zhao'), 'Wen Zhao');
});

test('displayName cuts a name of 29 characters to 27 characters and an ellipsis', () => {
  assert.equal(displayName(ABOVE_LIMIT), 'Maximiliana Featherstonehau…');
  assert.equal(displayName('x'.repeat(60)), `${'x'.repeat(27)}…`);
});

test('the Member cell shows the result of displayName', () => {
  const member = { id: 'm-9', name: ABOVE_LIMIT, email: 'max@x.example', role: 'member', lastActiveAt: null, joinedAt: '2025-01-01T00:00:00Z' };
  const other = { id: 'm-8', name: 'Wen Zhao', email: 'wen@x.example', role: 'viewer', lastActiveAt: null, joinedAt: '2025-01-01T00:00:00Z' };
  const html = renderMembersPage({ viewer: { id: 'm-1', role: 'owner' }, members: [member, other], query: '', selection: [], status: 'ready', now: '2026-03-10T12:00:00Z' });
  const text = html.replace(/<[^>]*>/g, ' ');
  assert.ok(text.includes('Maximiliana Featherstonehau…'));
  assert.ok(!text.includes(ABOVE_LIMIT));
});
