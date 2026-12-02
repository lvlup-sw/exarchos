/** The hidden witness of the rule for an address that the team has already. The harness copies it to `.gold/` in the tree. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { validateInvite } from '../src/admin/members/model.js';

const NOW = '2026-03-10T12:00:00Z';

/** A team with two members, one open invitation, one expired invitation and many seats. */
const CONTEXT = {
  seatLimit: 40,
  members: [
    { id: 'm-1', name: 'Dana', email: 'dana@x.example', role: 'owner' },
    { id: 'm-2', name: 'Omar', email: 'Omar.Haddad@x.example', role: 'owner' },
  ],
  invitations: [
    { id: 'i-1', email: 'Kai@y.example', role: 'member', sentAt: '2026-03-08T12:00:00Z' },
    { id: 'i-3', email: 'noor@y.example', role: 'viewer', sentAt: '2026-03-01T12:00:00Z' },
  ],
};

/** Returns the error text for a text of addresses, or null for an accepted text. */
function errorFor(emails) {
  const result = validateInvite({ emails, role: 'member' }, CONTEXT, NOW);
  return result.ok ? null : result.errors.emails;
}

test('the address of a member is refused, with no regard to case', () => {
  assert.equal(errorFor('dana@x.example'), 'dana@x.example is already a member.');
  assert.equal(errorFor('new@y.example, OMAR.haddad@x.example'), 'omar.haddad@x.example is already a member.');
});

test('the address of an invitation that is not expired is refused, with no regard to case', () => {
  assert.equal(errorFor('kai@y.example'), 'kai@y.example is already invited.');
});

test('the address of an expired invitation is accepted', () => {
  assert.equal(errorFor('noor@y.example'), null);
});

test('the error names the first such address of the input', () => {
  assert.equal(errorFor('new@y.example, kai@y.example, dana@x.example'), 'kai@y.example is already invited.');
});
