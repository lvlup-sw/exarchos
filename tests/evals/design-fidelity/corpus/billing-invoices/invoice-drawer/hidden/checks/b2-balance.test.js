/** A hidden gold test of the balance due. The harness copies it to `.gold/` in the tree. */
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

test('the balance due is the total less the payments', () => {
  assert.equal(invoiceTotals(invoice({ payments: payments(1200, 800), paidMinor: 2000 })).balanceMinor, 3000);
  assert.equal(invoiceTotals(invoice({})).balanceMinor, 5000);
});

test('the balance due is 0 when the payments are the total or more', () => {
  assert.equal(invoiceTotals(invoice({ payments: payments(5000), paidMinor: 5000 })).balanceMinor, 0);
  assert.equal(invoiceTotals(invoice({ payments: payments(3000, 2500), paidMinor: 5500 })).balanceMinor, 0);
  assert.equal(invoiceTotals(invoice({ payments: payments(3000, 2500), paidMinor: 5500 })).paidMinor, 5500);
});
