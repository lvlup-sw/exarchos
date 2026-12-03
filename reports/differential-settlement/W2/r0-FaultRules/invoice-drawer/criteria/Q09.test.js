/** Q09: an invoice whose payments are more than its total has a balance of 0. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { invoiceTotals } from '../src/billing/invoice-drawer.js';
import { getInvoice } from '../src/services/billing.js';

test('Q09: invoiceTotals gives balanceMinor 0 for an overpaid invoice', () => {
  const base = getInvoice('inv_1041');
  const payments = [
    { paidOn: '2026-02-20', amountMinor: 40000 },
    { paidOn: '2026-03-01', amountMinor: 80000 },
  ];
  const invoice = { ...base, payments, paidMinor: 120000 };
  const totals = invoiceTotals(invoice);
  assert.equal(totals.totalMinor, 98056, 'condition: the total of the invoice is 98056');
  assert.ok(120000 > totals.totalMinor, 'condition: the payments are more than the total');
  assert.equal(totals.balanceMinor, 0, 'Q09: the balance of an overpaid invoice is 0, not a negative amount');
  assert.ok(Object.is(totals.balanceMinor, 0), 'Q09: the balance is a plain 0');
});
