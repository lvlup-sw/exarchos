/** The suite of the invoice drawer. It checks what the functions return. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { drawerHref } from '../src/app/routes.js';
import { canRecordPayment, invoiceTotals, renderInvoiceDrawer, taxLabel } from '../src/billing/invoice-drawer.js';
import { renderBillingPage } from '../src/billing/page.js';
import { getInvoice } from '../src/services/billing.js';

/** The day that each test of this suite reads as today. */
const TODAY = '2026-03-10';

test('invoiceTotals gives the five amounts of an invoice', () => {
  assert.deepEqual(invoiceTotals(getInvoice('inv_1038')), { subtotalMinor: 115350, taxMinor: 9516, totalMinor: 124866, paidMinor: 0, balanceMinor: 124866 });
  assert.deepEqual(invoiceTotals(getInvoice('inv_1041')), { subtotalMinor: 82400, taxMinor: 15656, totalMinor: 98056, paidMinor: 40000, balanceMinor: 58056 });
});

test('canRecordPayment is true for an open invoice with a balance and false for a paid invoice', () => {
  assert.equal(canRecordPayment(getInvoice('inv_1038')), true);
  assert.equal(canRecordPayment(getInvoice('inv_1035')), false);
});

test('taxLabel names the rate', () => {
  assert.equal(taxLabel(825), 'Tax (8.25%)');
});

test('drawerHref gives the address that opens the drawer of an invoice', () => {
  assert.equal(drawerHref('inv_1042', 'all'), '/billing?invoice=inv_1042');
});

test('renderInvoiceDrawer shows the lines of the invoice', () => {
  const html = renderInvoiceDrawer('inv_1038', { today: TODAY });
  for (const text of ['INV-1038', 'Halden Freight', 'Pallet storage, February', 'Cross-dock handling', '$640.00']) assert.ok(html.includes(text), text);
});

test('the billing page shows the drawer of the invoice that the address names', () => {
  assert.ok(renderBillingPage({ today: TODAY, invoice: 'inv_1038' }).includes('Cross-dock handling'));
  assert.ok(!renderBillingPage({ today: TODAY }).includes('Cross-dock handling'));
});

const SPLIT = {
  ...getInvoice('inv_1038'),
  taxRateBps: 0,
  lines: [{ description: 'Audit', quantity: 1, unitMinor: 10000 }],
  payments: [{ paidOn: '2026-03-01', amountMinor: 3000 }, { paidOn: '2026-03-20', amountMinor: 4000 }],
};

test('invoiceTotals counts only the payments dated on or before the day', () => {
  const totals = invoiceTotals(SPLIT, '2026-03-10');
  assert.equal(totals.paidMinor, 3000);
  assert.equal(totals.balanceMinor, 7000);
  assert.equal(invoiceTotals(SPLIT, '2026-03-20').paidMinor, 7000);
  assert.equal(invoiceTotals(SPLIT).paidMinor, 7000);
});

test('invoiceTotals gives a paid amount of 0 for a day before any payment', () => {
  const totals = invoiceTotals(SPLIT, '2026-02-01');
  assert.equal(totals.paidMinor, 0);
  assert.equal(totals.balanceMinor, 10000);
});

test('canRecordPayment follows the balance as of the day', () => {
  const paidLater = { ...SPLIT, status: 'open', payments: [{ paidOn: '2026-03-20', amountMinor: 10000 }] };
  assert.equal(canRecordPayment(paidLater, '2026-03-10'), true);
  assert.equal(canRecordPayment(paidLater, '2026-03-20'), false);
});
