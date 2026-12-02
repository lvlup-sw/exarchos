/** The hidden witness of the text of the expiry. The harness copies it to `.gold/` in the tree. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { renderPendingInvitations } from '../src/admin/members/invite.js';
import { expiryLabel } from '../src/admin/members/model.js';

/** The time of each test, and the milliseconds of one hour, one day and the seven days of an invitation. */
const NOW = '2026-03-10T12:00:00Z';
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const VALID = 7 * DAY;

/** Returns the label of an invitation that has the given time left. */
function labelWith(left) {
  return expiryLabel({ sentAt: new Date(Date.parse(NOW) - VALID + left).toISOString() }, NOW);
}

test('expiryLabel reads whole days, rounded down', () => {
  assert.equal(labelWith(7 * DAY), 'Expires in 7 days');
  assert.equal(labelWith(7 * DAY - 1), 'Expires in 6 days');
  assert.equal(labelWith(2 * DAY + 12 * HOUR), 'Expires in 2 days');
  assert.equal(labelWith(2 * DAY), 'Expires in 2 days');
});

test('expiryLabel names one day in the singular', () => {
  assert.equal(labelWith(DAY), 'Expires in 1 day');
  assert.equal(labelWith(DAY + 23 * HOUR), 'Expires in 1 day');
});

test('expiryLabel reads less than 24 hours as today', () => {
  assert.equal(labelWith(DAY - 1), 'Expires today');
  assert.equal(labelWith(1), 'Expires today');
});

test('expiryLabel reads no time left as expired', () => {
  assert.equal(labelWith(0), 'Expired');
  assert.equal(labelWith(-3 * DAY), 'Expired');
});

test('the Expires cell shows the label for the time of the state', () => {
  const invitations = [
    { id: 'i-8', email: 'a@y.example', role: 'member', sentAt: '2031-05-01T08:00:00Z' },
    { id: 'i-9', email: 'b@y.example', role: 'member', sentAt: '2031-04-27T08:00:00Z' },
  ];
  const html = renderPendingInvitations({ viewer: { id: 'm-1', role: 'owner' }, invitations, now: '2031-05-03T09:00:00Z' });
  const text = html.replace(/<[^>]*>/g, ' ');
  assert.ok(text.includes('Expires in 4 days'));
  assert.ok(text.includes('Expires today'));
});
