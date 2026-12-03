/** Q12: expiryLabel for an invitation with 2 days and 6 hours left reads "Expires in 2 days". */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { expiryLabel } from '../src/admin/members/model.js';

const NOW = '2026-03-10T12:00:00Z';
const SENT_AT = '2026-03-05T18:00:00Z';
const DAY_MS = 24 * 60 * 60 * 1000;

test('Q12 expiryLabel rounds 2 days 6 hours left down to whole days', () => {
  const left = Date.parse(SENT_AT) + 7 * DAY_MS - Date.parse(NOW);
  assert.equal(left, 2 * DAY_MS + 6 * 60 * 60 * 1000, 'condition: the invitation has 2 days and 6 hours left');
  assert.equal(
    expiryLabel({ sentAt: SENT_AT }, NOW),
    'Expires in 2 days',
    'Q12: 2 days 6 hours left must read "Expires in 2 days"',
  );
});
