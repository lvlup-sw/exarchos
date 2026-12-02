/** The suite of the changes of the member list. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { changeRole, removeMember } from '../src/admin/members/actions.js';

/** A small team and its owner. */
const OWNER = { id: 'm-1', role: 'owner' };
const TEAM = [
  { id: 'm-1', name: 'Dana', role: 'owner' },
  { id: 'm-2', name: 'Priya', role: 'member' },
];

test('changeRole gives a member another role', () => {
  const result = changeRole(TEAM, OWNER, 'm-2', 'admin');
  assert.equal(result.ok, true);
  assert.equal(result.members[1].role, 'admin');
});

test('changeRole refuses a role that does not exist', () => {
  assert.deepEqual(changeRole(TEAM, OWNER, 'm-2', 'guest'), { ok: false, error: 'unknown-role' });
});

test('removeMember refuses a person who is not allowed', () => {
  assert.deepEqual(removeMember(TEAM, { id: 'm-2', role: 'member' }, 'm-1'), { ok: false, error: 'forbidden' });
});

test('removeMember takes a member out of the list', () => {
  assert.deepEqual(removeMember(TEAM, OWNER, 'm-2').members.map((member) => member.id), ['m-1']);
});
