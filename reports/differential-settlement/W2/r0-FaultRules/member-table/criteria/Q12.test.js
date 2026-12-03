import assert from 'node:assert/strict';
import { test } from 'node:test';

import { bulkSummary } from '../src/admin/members/model.js';

const OWNER = { id: 'm-1', role: 'owner' };

const TEAM = [
  { id: 'm-4', name: 'Priya Raman', email: 'priya@northwind.example', role: 'member', lastActiveAt: '2026-03-07T12:00:00Z', joinedAt: '2025-01-20T10:00:00Z' },
  { id: 'm-1', name: 'Dana Whitfield', email: 'dana@northwind.example', role: 'owner', lastActiveAt: '2026-03-10T11:40:00Z', joinedAt: '2024-01-15T09:00:00Z' },
  { id: 'm-5', name: 'Tomas Vidal', email: 'tomas@northwind.example', role: 'member', lastActiveAt: null, joinedAt: '2025-09-08T13:00:00Z' },
];

test('bulkSummary counts only the selected ids that name a member', () => {
  const selection = ['m-4', 'm-5', 'm-999'];
  assert.equal(selection.filter((id) => TEAM.some((member) => member.id === id)).length, 2, 'condition: two ids name members and one does not');
  assert.ok(!TEAM.some((member) => member.id === 'm-999'), 'condition: m-999 names no member');
  const summary = bulkSummary(selection, TEAM, OWNER);
  assert.equal(summary.count, 2, 'an id that names no member does not count, so the count is 2');
});
