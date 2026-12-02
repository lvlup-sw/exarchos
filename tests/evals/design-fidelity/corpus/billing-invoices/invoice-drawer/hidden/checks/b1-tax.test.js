/** A hidden gold test of the tax of an invoice. The harness copies it to `.gold/` in the tree. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { invoiceTotals } from '../src/billing/invoice-drawer.js';

/** Returns an invoice of the service with the given fields over an open invoice with one line and no tax. */
function invoice(fields) {
  return {
    id: 'inv_4001',
    number: 'INV-4001',
    customer: 'Brindle Works',
    issuedOn: '2026-02-02',
    dueOn: '2026-07-15',
    status: 'open',
    currency: 'USD',
    totalMinor: 5000,
    paidMinor: 0,
    taxRateBps: 0,
    lines: [{ description: 'Desk lamp', quantity: 1, unitMinor: 5000 }],
    payments: [],
    ...fields,
  };
}

/** Returns a list of lines with the given unit prices and the quantity 1. */
function lines(...prices) {
  return prices.map((unitMinor, index) => ({ description: `Part ${index + 1}`, quantity: 1, unitMinor }));
}

/** Returns a list of payments with the given amounts. */
function payments(...amounts) {
  return amounts.map((amountMinor) => ({ paidOn: '2026-03-01', amountMinor }));
}

test('a half of a minor unit of tax rounds up', () => {
  assert.equal(invoiceTotals(invoice({ lines: lines(200), taxRateBps: 825, totalMinor: 217 })).taxMinor, 17);
  assert.equal(invoiceTotals(invoice({ lines: lines(1000), taxRateBps: 825, totalMinor: 1083 })).taxMinor, 83);
});

test('less than a half of a minor unit of tax rounds down', () => {
  assert.equal(invoiceTotals(invoice({ lines: lines(100), taxRateBps: 825, totalMinor: 108 })).taxMinor, 8);
  assert.equal(invoiceTotals(invoice({ lines: lines(115350), taxRateBps: 825, totalMinor: 124866 })).taxMinor, 9516);
});

test('the tax is taken one time on the subtotal and not line by line', () => {
  const totals = invoiceTotals(invoice({ lines: lines(200, 200, 200), taxRateBps: 825, totalMinor: 650 }));
  assert.equal(totals.subtotalMinor, 600);
  assert.equal(totals.taxMinor, 50);
  assert.equal(totals.totalMinor, 650);
});
