/** The hidden witness of the rule for an available bulk action. The harness copies it to `.gold/` in the tree. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { bulkSummary } from '../src/admin/members/model.js';

/** A team with two owners, one admin, two members and one viewer. */
const TEAM = [
  { id: 'm-1', name: 'Dana', email: 'dana@x.example', role: 'owner' },
  { id: 'm-2', name: 'Omar', email: 'omar@x.example', role: 'owner' },
  { id: 'm-3', name: 'Bea', email: 'bea@x.example', role: 'admin' },
  { id: 'm-4', name: 'Priya', email: 'priya@x.example', role: 'member' },
  { id: 'm-5', name: 'Tomas', email: 'tomas@x.example', role: 'member' },
  { id: 'm-6', name: 'Wen', email: 'wen@x.example', role: 'viewer' },
];
const OWNER = { id: 'm-1', role: 'owner' };
const ADMIN = { id: 'm-3', role: 'admin' };

/** Returns the two flags of a summary. */
function flags(selection, viewer) {
  const { canChangeRole, canRemove } = bulkSummary(selection, TEAM, viewer);
  return { canChangeRole, canRemove };
}

test('an action is available when the viewer can do it on each selected member', () => {
  assert.deepEqual(flags(['m-4', 'm-5', 'm-6'], OWNER), { canChangeRole: true, canRemove: true });
  assert.deepEqual(flags(['m-4', 'm-6'], ADMIN), { canChangeRole: true, canRemove: true });
});

test('one member that the viewer cannot remove makes Remove not available', () => {
  assert.deepEqual(flags(['m-2', 'm-4'], OWNER), { canChangeRole: true, canRemove: false });
  assert.deepEqual(flags(['m-4', 'm-2'], OWNER), { canChangeRole: true, canRemove: false });
});

test('one member that the viewer cannot manage makes each action not available', () => {
  assert.deepEqual(flags(['m-4', 'm-2'], ADMIN), { canChangeRole: false, canRemove: false });
  assert.deepEqual(flags(['m-1', 'm-4'], OWNER), { canChangeRole: false, canRemove: false });
});

test('no action is available with no selected member', () => {
  assert.deepEqual(flags([], OWNER), { canChangeRole: false, canRemove: false });
  assert.deepEqual(flags([], ADMIN), { canChangeRole: false, canRemove: false });
});
