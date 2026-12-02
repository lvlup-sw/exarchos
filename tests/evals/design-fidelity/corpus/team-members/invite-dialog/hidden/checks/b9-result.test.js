/** The hidden witness of the result of the form of the dialog. The harness copies it to `.gold/` in the tree. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { validateInvite } from '../src/admin/members/model.js';

/** A team with one member and many seats. */
const CONTEXT = { seatLimit: 30, members: [{ id: 'm-1', name: 'Dana', email: 'dana@x.example', role: 'owner' }], invitations: [] };
const NOW = '2026-03-10T12:00:00Z';

test('an accepted form gives one invitation for each address, in the order of the input', () => {
  const result = validateInvite({ emails: 'zoe@y.example, adam@y.example, mia@y.example', role: 'admin' }, CONTEXT, NOW);
  assert.deepEqual(result, {
    ok: true,
    invitations: [
      { email: 'zoe@y.example', role: 'admin' },
      { email: 'adam@y.example', role: 'admin' },
      { email: 'mia@y.example', role: 'admin' },
    ],
  });
});

test('each invitation has the role of the form', () => {
  const result = validateInvite({ emails: 'zoe@y.example', role: 'viewer' }, CONTEXT, NOW);
  assert.deepEqual(result.invitations, [{ email: 'zoe@y.example', role: 'viewer' }]);
});

test('a refused form gives one error text and no invitation', () => {
  const result = validateInvite({ emails: 'zoe.y.example', role: 'viewer' }, CONTEXT, NOW);
  assert.deepEqual(Object.keys(result), ['ok', 'errors']);
  assert.equal(result.ok, false);
  assert.deepEqual(Object.keys(result.errors), ['emails']);
  assert.equal(typeof result.errors.emails, 'string');
});
