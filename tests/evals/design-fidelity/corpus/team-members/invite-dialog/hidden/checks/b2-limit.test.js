/** The hidden witness of the limit of one invitation form. The harness copies it to `.gold/` in the tree. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { validateInvite } from '../src/admin/members/model.js';

/** A team with one member and fifty seats. */
const CONTEXT = { seatLimit: 50, members: [{ id: 'm-1', name: 'Dana', email: 'dana@x.example', role: 'owner' }], invitations: [] };
const NOW = '2026-03-10T12:00:00Z';

/** Returns a text with the given number of addresses. */
function addresses(count) {
  return Array.from({ length: count }, (_, index) => `p${index + 1}@x.example`).join(', ');
}

test('validateInvite accepts 10 addresses', () => {
  const result = validateInvite({ emails: addresses(10), role: 'viewer' }, CONTEXT, NOW);
  assert.equal(result.ok, true);
  assert.equal(result.invitations.length, 10);
});

test('validateInvite refuses 11 addresses', () => {
  assert.deepEqual(validateInvite({ emails: addresses(11), role: 'viewer' }, CONTEXT, NOW), { ok: false, errors: { emails: 'You can invite 10 people at a time.' } });
});
