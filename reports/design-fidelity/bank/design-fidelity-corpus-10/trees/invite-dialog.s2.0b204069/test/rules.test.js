/** The suite of each rule check of the invitation form, run on its own. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  checkAddressCount,
  checkAnyAddress,
  checkSeats,
  checkUnknownAddresses,
  checkValidAddresses,
  groupEmails,
  INVITE_RULES,
  parseEmails,
} from '../src/admin/members/model.js';

const NOW = '2026-03-10T12:00:00Z';
const CONTEXT = {
  seatLimit: 5,
  members: [{ id: 'm-1', name: 'Dana', email: 'dana@northwind.example', role: 'owner' }],
  invitations: [
    { id: 'i-1', email: 'kai@partner.example', role: 'member', sentAt: '2026-03-08T12:00:00Z' },
    { id: 'i-2', email: 'old@partner.example', role: 'member', sentAt: '2026-03-01T12:00:00Z' },
  ],
};

function group(text) {
  return groupEmails(parseEmails(text), CONTEXT, NOW);
}

test('groupEmails sorts addresses into invalid, known and new', () => {
  const groups = group('bad, dana@northwind.example, kai@partner.example, old@partner.example, new@partner.example');
  assert.deepEqual(groups.invalid, ['bad']);
  assert.deepEqual(groups.known, [
    { email: 'dana@northwind.example', kind: 'member' },
    { email: 'kai@partner.example', kind: 'invited' },
  ]);
  assert.deepEqual(groups.fresh, ['old@partner.example', 'new@partner.example']);
});

test('checkAnyAddress refuses an empty form', () => {
  assert.notEqual(checkAnyAddress(group('')), '');
  assert.equal(checkAnyAddress(group('a@b.example')), '');
});

test('checkValidAddresses names the first text that is no address', () => {
  assert.equal(checkValidAddresses(group('a@b.example, nope, worse')), 'nope is not a valid email address.');
  assert.equal(checkValidAddresses(group('a@b.example')), '');
});

test('checkAddressCount refuses more than ten addresses', () => {
  const many = Array.from({ length: 11 }, (_, i) => `u${i}@b.example`).join(',');
  assert.notEqual(checkAddressCount(group(many)), '');
  assert.equal(checkAddressCount(group(many.split(',').slice(0, 10).join(','))), '');
});

test('checkUnknownAddresses names a member and an open invitation', () => {
  assert.equal(checkUnknownAddresses(group('dana@northwind.example')), 'dana@northwind.example is already a member.');
  assert.equal(checkUnknownAddresses(group('kai@partner.example')), 'kai@partner.example is already invited.');
  assert.equal(checkUnknownAddresses(group('old@partner.example')), '');
});

test('checkSeats compares the addresses with the free seats', () => {
  assert.equal(checkSeats(group('a@b.example, c@b.example, d@b.example'), CONTEXT, NOW), '');
  assert.equal(checkSeats(group('a@b.example, c@b.example, d@b.example, e@b.example'), CONTEXT, NOW), 'Only 3 seats left.');
});

test('INVITE_RULES runs the already-known check before the seat check', () => {
  assert.ok(INVITE_RULES.indexOf(checkUnknownAddresses) < INVITE_RULES.indexOf(checkSeats));
});
