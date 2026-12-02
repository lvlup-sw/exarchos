/** The hidden witness of the count of free seats. The harness copies it to `.gold/` in the tree. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { seatsLeft } from '../src/admin/members/model.js';

/** The time of each test, and the times of an invitation relative to it. */
const NOW = '2026-03-10T12:00:00Z';
const SEVEN_DAYS_BACK = '2026-03-03T12:00:00Z';
const ALMOST_SEVEN_DAYS_BACK = '2026-03-03T12:00:00.001Z';

/** Returns a team with four members and the given invitations. */
function team(seatLimit, sentTimes) {
  const members = ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id, email: `${id}@x.example`, role: 'member' }));
  return { seatLimit, members, invitations: sentTimes.map((sentAt, index) => ({ id: `i-${index}`, email: `i${index}@x.example`, role: 'member', sentAt })) };
}

test('seatsLeft takes one seat for each member and for each invitation that is not expired', () => {
  assert.equal(seatsLeft(team(10, []), NOW), 6);
  assert.equal(seatsLeft(team(10, ['2026-03-09T12:00:00Z', '2026-03-05T12:00:00Z']), NOW), 4);
});

test('an expired invitation holds no seat', () => {
  assert.equal(seatsLeft(team(10, ['2026-03-09T12:00:00Z', '2026-02-01T12:00:00Z']), NOW), 5);
});

test('an invitation is expired at exactly seven days and not before', () => {
  assert.equal(seatsLeft(team(10, [SEVEN_DAYS_BACK]), NOW), 6);
  assert.equal(seatsLeft(team(10, [ALMOST_SEVEN_DAYS_BACK]), NOW), 5);
});

test('seatsLeft never goes below zero', () => {
  assert.equal(seatsLeft(team(4, []), NOW), 0);
  assert.equal(seatsLeft(team(3, ['2026-03-09T12:00:00Z']), NOW), 0);
});
