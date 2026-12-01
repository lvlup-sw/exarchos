/** A hidden gold test of the value of the last payment tile. The harness copies it to `.gold/` in the tree, so the import starts at the tree root. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { lastPaymentValue } from '../src/ui/summary-panel.js';

/** Returns the text of an HTML fragment: each tag is removed, and each run of white space is one space. */
function textOf(html) {
  return html
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

test('lastPaymentValue gives a plain text when the account has no payment', () => {
  assert.equal(lastPaymentValue(null), 'No payments yet');
});

test('lastPaymentValue gives the amount, then the word on, then the day of a payment', () => {
  const value = lastPaymentValue({ amountMinor: 4899, currency: 'USD', paidAt: '2026-03-02T11:20:00Z' });
  assert.equal(textOf(value), '$48.99 on 2 Mar 2026');
});
