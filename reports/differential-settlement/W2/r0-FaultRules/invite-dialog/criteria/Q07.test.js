/** Q07: only an invitation that is not expired takes a seat in seatsLeft. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { seatsLeft } from '../src/admin/members/model.js';

const NOW = '2026-03-10T12:00:00Z';

const MEMBERS = [
  { id: 'm-1', name: 'Dana Whitfield', email: 'dana@northwind.example', role: 'owner' },
  { id: 'm-4', name: 'Priya Raman', email: 'priya@northwind.example', role: 'member' },
];

const OPEN = { id: 'i-1', email: 'kai@partner.example', role: 'member', sentAt: '2026-03-08T12:00:00Z' };
const EXPIRED_A = { id: 'i-2', email: 'lena@partner.example', role: 'viewer', sentAt: '2026-02-28T12:00:00Z' };
const EXPIRED_B = { id: 'i-3', email: 'noor@partner.example', role: 'viewer', sentAt: '2026-03-01T12:00:00Z' };

test('seatsLeft: an open invitation takes one seat and each expired invitation takes none', () => {
  const context = { seatLimit: 10, members: MEMBERS, invitations: [OPEN, EXPIRED_A, EXPIRED_B] };
  assert.equal(seatsLeft(context, NOW), 7, 'only the one invitation that is not expired takes a seat: 10 - 2 members - 1 = 7');
});

test('seatsLeft: a team with only expired invitations has the seats of its members taken and no more', () => {
  const context = { seatLimit: 10, members: MEMBERS, invitations: [EXPIRED_A, EXPIRED_B] };
  assert.equal(seatsLeft(context, NOW), 8, 'expired invitations take no seat: 10 - 2 members = 8');
});

test('seatsLeft: the open invitation alone takes exactly one seat', () => {
  const context = { seatLimit: 10, members: MEMBERS, invitations: [OPEN] };
  assert.equal(seatsLeft(context, NOW), 7, 'an invitation that is not expired takes one seat');
});
