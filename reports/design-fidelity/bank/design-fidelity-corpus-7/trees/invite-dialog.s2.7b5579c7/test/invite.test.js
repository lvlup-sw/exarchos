/** The suite of the invitation dialog and of the pending invitations. It checks what the functions return. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { renderInviteDialog, renderPendingInvitations } from '../src/admin/members/invite.js';
import { expiryLabel, parseEmails, seatsLeft, validateInvite } from '../src/admin/members/model.js';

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

/** Returns the context with another seat limit. */
function withSeats(seatLimit) {
  return { ...CONTEXT, seatLimit };
}

/** Returns the given number of new addresses as one text. */
function addresses(count) {
  return Array.from({ length: count }, (_, index) => `new${index}@partner.example`).join(', ');
}

/** Returns the error text of a refused form. */
function errorOf(emails, context = CONTEXT) {
  return validateInvite({ emails, role: 'member' }, context, NOW).errors.emails;
}

test('parseEmails divides at commas, semicolons and white space, and keeps the first place of an address', () => {
  assert.deepEqual(parseEmails(' Bo@Partner.example;ana@partner.example\n\tbo@partner.example,, cy@partner.example '), ['bo@partner.example', 'ana@partner.example', 'cy@partner.example']);
  assert.deepEqual(parseEmails(''), []);
});

test('seatsLeft gives a seat back at exactly seven days and never goes below zero', () => {
  assert.equal(seatsLeft(CONTEXT, '2026-03-13T11:59:59Z'), 6);
  assert.equal(seatsLeft(CONTEXT, '2026-03-13T12:00:00Z'), 7);
  assert.equal(seatsLeft(withSeats(3), NOW), 0);
});

test('expiryLabel follows the content rules at each border', () => {
  assert.equal(expiryLabel({ sentAt: '2026-03-03T12:00:00Z' }, NOW), 'Expired');
  assert.equal(expiryLabel({ sentAt: '2026-03-03T12:00:01Z' }, NOW), 'Expires today');
  assert.equal(expiryLabel({ sentAt: '2026-03-04T11:59:59Z' }, NOW), 'Expires today');
  assert.equal(expiryLabel({ sentAt: '2026-03-04T12:00:00Z' }, NOW), 'Expires in 1 day');
  assert.equal(expiryLabel({ sentAt: '2026-03-05T11:59:59Z' }, NOW), 'Expires in 1 day');
  assert.equal(expiryLabel({ sentAt: NOW }, NOW), 'Expires in 7 days');
});

test('validateInvite shows the first broken rule in the order of the design', () => {
  assert.equal(errorOf(' ,; '), 'Enter at least one email address.');
  assert.equal(errorOf(`${addresses(11)}, new.person, other`), 'new.person is not a valid email address.');
  assert.equal(errorOf(`KAI@partner.example, ${addresses(10)}`), 'You can invite 10 people at a time.');
  assert.equal(errorOf(`ana@partner.example, KAI@partner.example, Dana@Northwind.example`, withSeats(4)), 'kai@partner.example is already invited.');
  assert.equal(errorOf('Dana@Northwind.example, kai@partner.example'), 'dana@northwind.example is already a member.');
});

test('validateInvite accepts as many addresses as the limit and as the free seats', () => {
  assert.equal(validateInvite({ emails: addresses(10), role: 'viewer' }, withSeats(14), NOW).invitations.length, 10);
  assert.equal(validateInvite({ emails: addresses(6), role: 'viewer' }, CONTEXT, NOW).ok, true);
  assert.equal(errorOf(addresses(7)), 'Only 6 seats left.');
  assert.equal(errorOf(addresses(2), withSeats(5)), 'Only 1 seat left.');
  assert.equal(errorOf(addresses(1), withSeats(4)), 'No seats left.');
});

test('validateInvite lets an expired invitation be sent again', () => {
  const result = validateInvite({ emails: 'Lena@partner.example', role: 'admin' }, CONTEXT, '2026-03-13T12:00:00Z');
  assert.deepEqual(result, { ok: true, invitations: [{ email: 'lena@partner.example', role: 'admin' }] });
});

test('renderInviteDialog shows the seats, and keeps the form of a refused form', () => {
  const html = renderInviteDialog({ viewer: { id: 'm-3', role: 'admin' }, context: CONTEXT, now: NOW, form: { emails: 'kai@partner.example, new.person', role: 'viewer' }, errors: { emails: 'new.person is not a valid email address.' } });
  assert.ok(html.includes('<form class="invite-dialog__form" id="invite-form" method="post" action="/admin/members/invite">'));
  assert.ok(html.includes('id="invite-seats">6 of 10 seats left</p>'));
  assert.ok(html.includes('aria-invalid="true" aria-describedby="invite-emails-error">kai@partner.example, new.person</textarea>'));
  assert.ok(html.includes('role="alert">new.person is not a valid email address.</p>'));
  assert.ok(html.includes('<option value="viewer" selected>Viewer</option>'));
  assert.ok(!html.includes('value="owner"'));
  assert.ok(html.indexOf('>Cancel<') < html.indexOf('type="submit" form="invite-form">Send invitations<'));
  assert.ok(!html.includes('style='));
});

test('renderInviteDialog disables the send button of a team with no free seat', () => {
  const html = renderInviteDialog({ viewer: OWNER, context: withSeats(4), now: NOW });
  assert.ok(html.includes('id="invite-seats">No seats left</p>'));
  assert.ok(html.includes('type="submit" disabled form="invite-form">Send invitations<'));
  assert.ok(!html.includes('aria-invalid'));
});

test('renderPendingInvitations counts the invitations, marks the expired one and asks the permissions', () => {
  const invitations = [...CONTEXT.invitations, { id: 'i-3', email: 'noor@partner.example', role: 'admin', sentAt: '2026-03-03T12:00:00Z' }];
  const html = renderPendingInvitations({ viewer: { id: 'm-3', role: 'admin' }, invitations, now: NOW });
  assert.ok(html.includes('id="pending-invitations"'));
  assert.ok(html.includes('>Pending invitations (3)</h2>'));
  assert.deepEqual([...html.matchAll(/data-col="(\w+)">(\w+)</g)].map((match) => match[2]), ['Email', 'Role', 'Expires', 'Actions']);
  assert.equal(html.split('data-tone="danger">Expired<').length - 1, 1);
  assert.ok(html.includes('<td class="kit-table__cell">Expires in 5 days</td>'));
  assert.equal(html.split(' disabled').length - 1, 2);
  assert.ok(html.indexOf('value="i-3" disabled') !== -1);
  assert.ok(!html.includes('legacy-table'));
});

test('renderPendingInvitations gives no section to a team with no invitation', () => {
  assert.equal(renderPendingInvitations({ viewer: OWNER, invitations: [], now: NOW }), '');
});
