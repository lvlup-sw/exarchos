/** The hidden witness of the error for too few seats. The harness copies it to `.gold/` in the tree. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { validateInvite } from '../src/admin/members/model.js';

const NOW = '2026-03-10T12:00:00Z';

/** Returns a team with two members and the given number of free seats. */
function teamWith(freeSeats) {
  const members = ['a', 'b'].map((id) => ({ id, name: id, email: `${id}@x.example`, role: 'member' }));
  return { seatLimit: 2 + freeSeats, members, invitations: [] };
}

/** Returns the result for three new addresses and a team with the given number of free seats. */
function threeInto(freeSeats) {
  return validateInvite({ emails: 'p1@y.example, p2@y.example, p3@y.example', role: 'member' }, teamWith(freeSeats), NOW);
}

test('as many addresses as free seats are accepted', () => {
  assert.equal(threeInto(3).ok, true);
  assert.equal(threeInto(4).ok, true);
});

test('one address more than the free seats is refused with the count of the seats', () => {
  assert.deepEqual(threeInto(2), { ok: false, errors: { emails: 'Only 2 seats left.' } });
});

test('the error names one seat in the singular', () => {
  assert.deepEqual(threeInto(1), { ok: false, errors: { emails: 'Only 1 seat left.' } });
});

test('the error for no free seat has its own text', () => {
  assert.deepEqual(threeInto(0), { ok: false, errors: { emails: 'No seats left.' } });
});
