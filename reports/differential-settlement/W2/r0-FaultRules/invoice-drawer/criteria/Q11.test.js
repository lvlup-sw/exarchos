/** Q11: invoiceTotals takes the tax once on the sum of the line totals. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { invoiceTotals } from '../src/billing/invoice-drawer.js';

/** Builds an invoice of the shape of getInvoice with the given lines and rate. */
function makeInvoice(lines, taxRateBps) {
  const subtotal = lines.reduce((sum, line) => sum + line.quantity * line.unitMinor, 0);
  return {
    id: 'inv_q11',
    number: 'INV-Q11',
    customer: 'Test Customer',
    issuedOn: '2026-02-01',
    dueOn: '2026-03-01',
    status: 'open',
    currency: 'USD',
    totalMinor: subtotal,
    paidMinor: 0,
    taxRateBps,
    lines,
    payments: [],
  };
}

test('Q11: two lines of 150 at 8.25% take one tax of 25, not two line taxes of 12', () => {
  const invoice = makeInvoice(
    [
      { description: 'Line A', quantity: 1, unitMinor: 150 },
      { description: 'Line B', quantity: 1, unitMinor: 150 },
    ],
    825,
  );
  assert.equal(invA(invoice).subtotalMinor, 300, 'condition: the subtotal is the sum of the line totals');
  const totals = invoiceTotals(invoice);
  assert.equal(totals.taxMinor, 25, 'Q11: tax is one rounded result on the sum of the line totals (300 * 8.25% = 24.75 -> 25)');
  assert.equal(totals.totalMinor, 325, 'Q11: total is subtotal plus the one tax');
});

test('Q11: two lines of 40 at 8.25% take one tax of 7, not two line taxes of 3', () => {
  const invoice = makeInvoice(
    [
      { description: 'Line A', quantity: 1, unitMinor: 40 },
      { description: 'Line B', quantity: 2, unitMinor: 20 },
    ],
    825,
  );
  const totals = invoiceTotals(invoice);
  assert.equal(totals.subtotalMinor, 80, 'condition: the subtotal is the sum of the line totals');
  assert.equal(totals.taxMinor, 7, 'Q11: tax is one rounded result on the sum of the line totals (80 * 8.25% = 6.6 -> 7)');
  assert.equal(totals.totalMinor, 87, 'Q11: total is subtotal plus the one tax');
});

/** Returns the totals of an invoice. */
function invA(invoice) {
  return invoiceTotals(invoice);
}
