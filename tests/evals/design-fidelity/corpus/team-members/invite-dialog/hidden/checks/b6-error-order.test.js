/** The hidden witness of the order of the errors. The harness copies it to `.gold/` in the tree. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { validateInvite } from '../src/admin/members/model.js';

const NOW = '2026-03-10T12:00:00Z';

/** A team with one member, one open invitation and one free seat. */
const CONTEXT = {
  seatLimit: 3,
  members: [{ id: 'm-1', name: 'Dana', email: 'dana@x.example', role: 'owner' }],
  invitations: [{ id: 'i-1', email: 'kai@y.example', role: 'member', sentAt: '2026-03-08T12:00:00Z' }],
};

/** Returns the result for a text of addresses. */
function check(emails) {
  return validateInvite({ emails, role: 'member' }, CONTEXT, NOW);
}

/** Returns a text with the given number of new addresses. */
function addresses(count) {
  return Array.from({ length: count }, (_, index) => `p${index + 1}@z.example`).join(', ');
}

test('a form with no address gets the first error', () => {
  assert.deepEqual(check(''), { ok: false, errors: { emails: 'Enter at least one email address.' } });
  assert.deepEqual(check('   '), { ok: false, errors: { emails: 'Enter at least one email address.' } });
  assert.deepEqual(validateInvite({ role: 'member' }, CONTEXT, NOW), { ok: false, errors: { emails: 'Enter at least one email address.' } });
});

test('a text that is no address gets the second error, with the first such text of the input', () => {
  assert.deepEqual(check('ana@z.example, bo.z.example, cy@'), { ok: false, errors: { emails: 'bo.z.example is not a valid email address.' } });
});

test('a text that is no address comes before the limit', () => {
  assert.deepEqual(check(`${addresses(14)}, not-an-address`), { ok: false, errors: { emails: 'not-an-address is not a valid email address.' } });
});

test('the limit comes before an address that the team has already', () => {
  assert.deepEqual(check(`${addresses(14)}, dana@x.example`), { ok: false, errors: { emails: 'You can invite 10 people at a time.' } });
});

test('an address that the team has already comes before the seats', () => {
  assert.deepEqual(check('p1@z.example, p2@z.example, dana@x.example'), { ok: false, errors: { emails: 'dana@x.example is already a member.' } });
});
