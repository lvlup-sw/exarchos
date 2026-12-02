/** The hidden witness of the order of the rows. The harness copies it to `.gold/` in the tree. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { orderMembers } from '../src/admin/members/model.js';
import { renderMembersPage } from '../src/admin/members/page.js';

/** Returns one member with the given id, name, role and address. */
function person(id, name, role, email = `${id}@x.example`) {
  return { id, name, email, role, lastActiveAt: null, joinedAt: '2025-01-01T00:00:00Z' };
}

/** Returns the ids of a list of members. */
function idsOf(members) {
  return members.map((member) => member.id);
}

test('orderMembers sorts by the rank of the role first', () => {
  const team = [person('a', 'Ann', 'viewer'), person('b', 'Bo', 'member'), person('c', 'Cy', 'admin'), person('d', 'Di', 'owner')];
  assert.deepEqual(idsOf(orderMembers(team)), ['d', 'c', 'b', 'a']);
});

test('orderMembers sorts by name with no regard to case inside one role', () => {
  const team = [person('a', 'bob', 'member'), person('b', 'Carl', 'member'), person('c', 'adam', 'member'), person('d', 'Dan', 'member')];
  assert.deepEqual(idsOf(orderMembers(team)), ['c', 'a', 'b', 'd']);
});

test('orderMembers sorts two equal names by their addresses', () => {
  const team = [person('a', 'Sam Lee', 'member', 'z@x.example'), person('b', 'sam lee', 'member', 'a@x.example')];
  assert.deepEqual(idsOf(orderMembers(team)), ['b', 'a']);
  assert.deepEqual(idsOf(orderMembers([...team].reverse())), ['b', 'a']);
});

test('the table shows the rows in the order of orderMembers', () => {
  const team = [person('a', 'bob', 'member'), person('b', 'Zed', 'owner'), person('c', 'Amy', 'member'), person('d', 'Cy', 'admin')];
  const html = renderMembersPage({ viewer: { id: 'b', role: 'owner' }, members: team, query: '', selection: [], status: 'ready', now: '2026-03-10T12:00:00Z' });
  const text = html.replace(/<[^>]*>/g, ' ');
  const shown = [...team].sort((left, right) => text.indexOf(left.email) - text.indexOf(right.email));
  assert.ok(team.every((member) => text.includes(member.email)));
  assert.deepEqual(idsOf(shown), idsOf(orderMembers(team)));
  assert.deepEqual(idsOf(shown), ['b', 'd', 'c', 'a']);
});
