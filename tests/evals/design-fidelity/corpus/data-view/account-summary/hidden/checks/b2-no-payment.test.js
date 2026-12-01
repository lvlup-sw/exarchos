/** A hidden gold test of an account with no payment. The harness copies it to `.gold/` in the tree, so the import starts at the tree root. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { lastPaymentValue } from '../src/ui/summary-panel.js';

test('lastPaymentValue gives a plain text when the account has no payment', () => {
  assert.equal(lastPaymentValue(null), 'No payments yet');
});

test('lastPaymentValue still shows the amount and the day of a payment', () => {
  const value = lastPaymentValue({ amountMinor: 4899, currency: 'USD', paidAt: '2026-03-02T11:20:00Z' });
  assert.ok(value.includes('$48.99'));
  assert.ok(value.includes(' on '));
  assert.ok(value.includes('2 Mar 2026'));
});
