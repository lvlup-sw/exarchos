/** The hidden witness of the order that the export keeps. The harness copies it to `.gold/` in the tree. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { membersCsv } from '../src/admin/members/export.js';
import { sortMembers } from '../src/admin/members/model.js';

/** A team whose order by role differs from its order by name. */
const TEAM = [
  { id: 'a', name: 'Zed Young', email: 'zed@x.example', role: 'owner', joinedAt: '2024-01-15T09:00:00Z' },
  { id: 'b', name: 'adam cole', email: 'adam@x.example', role: 'viewer', joinedAt: '2025-01-20T10:00:00Z' },
  { id: 'c', name: 'Bea Lind', email: 'bea@x.example', role: 'admin', joinedAt: '2024-06-12T08:00:00Z' },
  { id: 'd', name: 'Moe Park', email: 'moe@x.example', role: 'member', joinedAt: '2025-09-08T13:00:00Z' },
];

test('sortMembers returns the members by name, whatever their role', () => {
  assert.deepEqual(sortMembers(TEAM).map((member) => member.id), ['b', 'c', 'd', 'a']);
});

test('the export prints the members by name', () => {
  const names = membersCsv(TEAM).trim().split('\n').slice(1).map((line) => line.split(',')[0]);
  assert.deepEqual(names, ['adam cole', 'Bea Lind', 'Moe Park', 'Zed Young']);
});
