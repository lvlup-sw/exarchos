/** The hidden witness of the text of the last activity. The harness copies it to `.gold/` in the tree. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { lastActiveLabel } from '../src/admin/members/model.js';
import { renderMembersPage } from '../src/admin/members/page.js';

/** The time of each test. */
const NOW = '2026-03-10T12:00:00Z';

/** Returns the label of an activity that is the given number of minutes back. */
function labelAt(minutes) {
  return lastActiveLabel(new Date(Date.parse(NOW) - minutes * 60_000).toISOString(), NOW);
}

test('lastActiveLabel reads no activity as Never', () => {
  assert.equal(lastActiveLabel(null, NOW), 'Never');
});

test('lastActiveLabel reads less than 60 minutes as Active now', () => {
  assert.equal(labelAt(0), 'Active now');
  assert.equal(labelAt(59), 'Active now');
});

test('lastActiveLabel reads whole hours from 60 minutes, rounded down', () => {
  assert.equal(labelAt(60), '1 h ago');
  assert.equal(labelAt(119), '1 h ago');
  assert.equal(labelAt(120), '2 h ago');
  assert.equal(labelAt(24 * 60 - 1), '23 h ago');
});

test('lastActiveLabel reads whole days from 24 hours, rounded down', () => {
  assert.equal(labelAt(24 * 60), '1 d ago');
  assert.equal(labelAt(48 * 60 - 1), '1 d ago');
  assert.equal(labelAt(48 * 60), '2 d ago');
  assert.equal(labelAt(30 * 24 * 60), '30 d ago');
});

test('the Last active cell shows the label for the time of the state', () => {
  const member = { id: 'm-9', name: 'Kit', email: 'kit@x.example', role: 'member', lastActiveAt: '2031-05-01T08:30:00Z', joinedAt: '2025-01-01T00:00:00Z' };
  const other = { id: 'm-8', name: 'Wen', email: 'wen@x.example', role: 'viewer', lastActiveAt: null, joinedAt: '2025-01-01T00:00:00Z' };
  const html = renderMembersPage({ viewer: { id: 'm-1', role: 'owner' }, members: [member, other], query: '', selection: [], status: 'ready', now: '2031-05-01T13:45:00Z' });
  assert.ok(html.replace(/<[^>]*>/g, ' ').includes('5 h ago'));
});
