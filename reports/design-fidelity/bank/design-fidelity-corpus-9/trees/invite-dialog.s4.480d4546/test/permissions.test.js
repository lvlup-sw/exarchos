/** The suite of the permission rules. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { assignableRoles, can, roleRank } from '#permissions';

/** One person of each role. */
const OWNER = { id: 'p-1', role: 'owner' };
const ADMIN = { id: 'p-2', role: 'admin' };
const MEMBER = { id: 'p-3', role: 'member' };

test('roleRank puts the owner first', () => {
  assert.ok(roleRank('owner') < roleRank('admin'));
  assert.ok(roleRank('member') < roleRank('viewer'));
});

test('an owner changes the role of an admin, and an admin does not', () => {
  assert.equal(can(OWNER, 'member.changeRole', ADMIN), true);
  assert.equal(can(ADMIN, 'member.changeRole', { id: 'p-9', role: 'admin' }), false);
});

test('nobody removes an owner', () => {
  assert.equal(can(OWNER, 'member.remove', { id: 'p-8', role: 'owner' }), false);
  assert.equal(can(OWNER, 'member.remove', MEMBER), true);
});

test('a member manages nobody', () => {
  assert.equal(can(MEMBER, 'member.remove', { id: 'p-7', role: 'viewer' }), false);
  assert.deepEqual(assignableRoles(MEMBER), []);
});

test('an admin gives the two lower roles', () => {
  assert.deepEqual(assignableRoles(ADMIN), ['member', 'viewer']);
});
