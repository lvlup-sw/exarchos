/** The suite of the invitation dialog and of the pending invitations. It checks what the functions return. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { renderInviteDialog, renderPendingInvitations } from '../src/admin/members/invite.js';
import { currentSeatUsage } from '../src/admin/members/data.js';
import { expiryLabel, isExpired, parseEmails, seatUsage, seatsLeft, validateInvite } from '../src/admin/members/model.js';

/** The time of each test. */
const NOW = '2026-03-10T12:00:00Z';

/** The person who looks at the screen. */
const OWNER = { id: 'm-1', role: 'owner' };

/** A team of two with two open invitations and ten seats. */
const CONTEXT = {
  seatLimit: 10,
  members: [
    { id: 'm-1', name: 'Dana Whitfield', email: 'dana@northwind.example', role: 'owner' },
    { id: 'm-4', name: 'Priya Raman', email: 'priya@northwind.example', role: 'member' },
  ],
  invitations: [
    { id: 'i-1', email: 'kai@partner.example', role: 'member', sentAt: '2026-03-08T12:00:00Z' },
    { id: 'i-2', email: 'lena@partner.example', role: 'viewer', sentAt: '2026-03-06T12:00:00Z' },
  ],
};

test('parseEmails reads two addresses with a comma between them', () => {
  assert.deepEqual(parseEmails('ana@partner.example, bo@partner.example'), ['ana@partner.example', 'bo@partner.example']);
});

test('seatsLeft takes the members and the open invitations from the seats', () => {
  assert.equal(seatsLeft(CONTEXT, NOW), 6);
});

test('validateInvite accepts a new address', () => {
  const result = validateInvite({ emails: 'ana@partner.example', role: 'member' }, CONTEXT, NOW);
  assert.deepEqual(result, { ok: true, invitations: [{ email: 'ana@partner.example', role: 'member' }] });
});

test('validateInvite refuses a text that is no address', () => {
  const result = validateInvite({ emails: 'ana.partner.example', role: 'member' }, CONTEXT, NOW);
  assert.equal(result.ok, false);
  assert.equal(typeof result.errors.emails, 'string');
});

test('expiryLabel reads an invitation with three days left', () => {
  assert.equal(expiryLabel({ sentAt: '2026-03-06T12:00:00Z' }, NOW), 'Expires in 3 days');
});

test('renderInviteDialog offers each role that an owner can give', () => {
  const html = renderInviteDialog({ viewer: OWNER, context: CONTEXT, now: NOW });
  for (const role of ['owner', 'admin', 'member', 'viewer']) assert.ok(html.includes(`value="${role}"`), role);
});

test('renderInviteDialog escapes the text of an error', () => {
  const html = renderInviteDialog({ viewer: OWNER, context: CONTEXT, now: NOW, form: { emails: '<b>', role: 'member' }, errors: { emails: '<b> is not a valid email address.' } });
  assert.ok(!html.includes('<b>'));
});

test('renderPendingInvitations lists each address', () => {
  const html = renderPendingInvitations({ viewer: OWNER, invitations: CONTEXT.invitations, now: NOW });
  for (const invitation of CONTEXT.invitations) assert.ok(html.includes(invitation.email), invitation.email);
});

test('seatUsage breaks the seats down and seatsLeft reads its free seats', () => {
  const usage = seatUsage(CONTEXT, NOW);
  assert.equal(usage.seatLimit, CONTEXT.seatLimit);
  assert.equal(usage.members, CONTEXT.members.length);
  assert.equal(usage.invitations, CONTEXT.invitations.filter((i) => !isExpired(i, NOW)).length);
  assert.equal(usage.free, seatsLeft(CONTEXT, NOW));
  assert.equal(seatUsage({ seatLimit: 1, members: CONTEXT.members, invitations: [] }, NOW).free, 0);
});

test('currentSeatUsage reads the sample data of the store', () => {
  assert.deepEqual(currentSeatUsage('2026-03-10T12:00:00Z'), { seatLimit: 10, members: 6, invitations: 2, free: 2 });
});
