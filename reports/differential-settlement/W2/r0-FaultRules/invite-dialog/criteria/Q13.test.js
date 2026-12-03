import assert from 'node:assert/strict';
import { test } from 'node:test';

import { seatsLeft, validateInvite } from '../src/admin/members/model.js';

const NOW = '2026-03-10T12:00:00Z';

const CONTEXT = {
  seatLimit: 5,
  members: [
    { id: 'm-1', name: 'Dana Whitfield', email: 'dana@northwind.example', role: 'owner' },
    { id: 'm-4', name: 'Priya Raman', email: 'priya@northwind.example', role: 'member' },
  ],
  invitations: [
    { id: 'i-1', email: 'kai@partner.example', role: 'member', sentAt: '2026-03-08T12:00:00Z' },
    { id: 'i-2', email: 'lena@partner.example', role: 'viewer', sentAt: '2026-03-06T12:00:00Z' },
  ],
};

test('Q13: a form with too many new addresses and one open-invitation address gives the known-address error', () => {
  assert.equal(seatsLeft(CONTEXT, NOW), 1, 'condition: one free seat');
  const emails = 'ana@partner.example, kai@partner.example, bo@partner.example';
  const result = validateInvite({ emails, role: 'member' }, CONTEXT, NOW);
  assert.equal(result.ok, false, 'condition: the form is refused');
  assert.equal(
    result.errors.emails,
    'kai@partner.example is already invited.',
    'Q13: the known-address error wins over the seat error'
  );
  assert.ok(!/seat/i.test(result.errors.emails), 'Q13: the error does not speak of seats');
});
