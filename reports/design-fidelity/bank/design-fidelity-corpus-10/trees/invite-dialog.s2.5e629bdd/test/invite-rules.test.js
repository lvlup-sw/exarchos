/** The suite of each rule check of the invitation form, one at a time. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { checkAddressCount, checkAnyAddress, checkNotOnTeam, checkSeats, checkValidAddresses, groupEmails, validateInvite } from '../src/admin/members/model.js';

const NOW = '2026-03-10T12:00:00Z';

const CONTEXT = {
  seatLimit: 10,
  members: [{ id: 'm-1', name: 'Dana', email: 'dana@northwind.example', role: 'owner' }],
  invitations: [
    { id: 'i-1', email: 'kai@partner.example', role: 'member', sentAt: '2026-03-08T12:00:00Z' },
    { id: 'i-2', email: 'old@partner.example', role: 'viewer', sentAt: '2026-03-03T12:00:00Z' },
  ],
};

test('groupEmails sorts the addresses into invalid, existing and new', () => {
  const emails = ['bad', 'dana@northwind.example', 'kai@partner.example', 'old@partner.example', 'ana@partner.example'];
  assert.deepEqual(groupEmails(emails, CONTEXT, NOW), {
    invalid: ['bad'],
    existing: [{ email: 'dana@northwind.example', reason: 'member' }, { email: 'kai@partner.example', reason: 'invited' }],
    fresh: ['old@partner.example', 'ana@partner.example'],
  });
});

test('checkAnyAddress refuses an empty list', () => {
  assert.notEqual(checkAnyAddress([]), '');
  assert.equal(checkAnyAddress(['a@b.co']), '');
});

test('checkValidAddresses names the first text that is no address', () => {
  const emails = ['a@b.co', 'x', 'y'];
  assert.equal(checkValidAddresses(groupEmails(emails, CONTEXT, NOW), emails), 'x is not a valid email address.');
  assert.equal(checkValidAddresses(groupEmails(['a@b.co'], CONTEXT, NOW), ['a@b.co']), '');
});

test('checkAddressCount accepts 10 and refuses 11', () => {
  const make = (n) => Array.from({ length: n }, (_, i) => `u${i}@b.co`);
  assert.equal(checkAddressCount(make(10)), '');
  assert.equal(checkAddressCount(make(11)), 'You can invite 10 people at a time.');
});

test('checkSeats reads the free seats', () => {
  assert.equal(checkSeats(['a', 'b', 'c'], CONTEXT, NOW), '');
  const tight = { ...CONTEXT, seatLimit: 3 };
  assert.equal(checkSeats(['a', 'b'], tight, NOW), 'Only 1 seat left.');
  assert.equal(checkSeats(['a', 'b', 'c'], { ...CONTEXT, seatLimit: 4 }, NOW), 'Only 2 seats left.');
  assert.equal(checkSeats(['a'], { ...CONTEXT, seatLimit: 2 }, NOW), 'No seats left.');
});

test('checkNotOnTeam names the first address of a member or an open invitation', () => {
  const emails = ['ana@partner.example', 'kai@partner.example', 'dana@northwind.example'];
  assert.equal(checkNotOnTeam(groupEmails(emails, CONTEXT, NOW), emails), 'kai@partner.example is already invited.');
  const one = ['dana@northwind.example'];
  assert.equal(checkNotOnTeam(groupEmails(one, CONTEXT, NOW), one), 'dana@northwind.example is already a member.');
  assert.equal(checkNotOnTeam(groupEmails(['old@partner.example'], CONTEXT, NOW), ['old@partner.example']), '');
});

test('validateInvite shows the seat error before the team error', () => {
  const tight = { ...CONTEXT, seatLimit: 3 };
  const result = validateInvite({ emails: 'kai@partner.example, a@b.co, c@d.co', role: 'member' }, tight, NOW);
  assert.equal(result.errors.emails, 'Only 1 seat left.');
});
