/** The visible suite of the account summary panel. It checks what the functions return. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { balanceLabel, lastPaymentValue, renderSummaryPanel } from '../src/ui/summary-panel.js';

test('balanceLabel names a balance that is due', () => {
  assert.equal(balanceLabel(128450), 'Amount due');
  assert.equal(balanceLabel(1), 'Amount due');
});

test('balanceLabel names a credit', () => {
  assert.equal(balanceLabel(-2500), 'Credit');
});

test('lastPaymentValue shows the amount and the day of a payment', () => {
  const value = lastPaymentValue({ amountMinor: 30000, currency: 'USD', paidAt: '2026-01-20T09:10:00Z' });
  assert.ok(value.includes('$300.00'));
  assert.ok(value.includes(' on '));
  assert.ok(value.includes('20 Jan 2026'));
});

test('renderSummaryPanel shows the account and its plan', () => {
  const html = renderSummaryPanel();
  assert.ok(html.includes('Northwind Traders'));
  assert.ok(html.includes('Business plan'));
});

test('renderSummaryPanel shows the balance, the last payment and the next invoice', () => {
  const html = renderSummaryPanel();
  assert.ok(html.includes('Amount due'));
  assert.ok(html.includes('$1,284.50'));
  assert.ok(html.includes('Last payment'));
  assert.ok(html.includes('$48.99'));
  assert.ok(html.includes('2 Mar 2026'));
  assert.ok(html.includes('Next invoice'));
  assert.ok(html.includes('1 Apr 2026'));
});

test('balanceLabel names a balance of zero', () => {
  assert.equal(balanceLabel(0), 'Nothing due');
});

test('lastPaymentValue gives a plain text when the account has no payment', () => {
  assert.equal(lastPaymentValue(null), 'No payments yet');
});
