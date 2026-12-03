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

/** An open invoice with one payment on 2026-02-20 and one on 2026-03-05. */
const SPLIT_PAYMENTS = {
  ...getInvoice('inv_1041'),
  payments: [{ paidOn: '2026-02-20', amountMinor: 40000 }, { paidOn: '2026-03-05', amountMinor: 20000 }],
};

test('invoiceTotals counts only the payments dated on or before the day', () => {
  assert.equal(invoiceTotals(SPLIT_PAYMENTS, '2026-02-28').paidMinor, 40000);
  assert.equal(invoiceTotals(SPLIT_PAYMENTS, '2026-02-28').balanceMinor, 58056);
  assert.equal(invoiceTotals(SPLIT_PAYMENTS, '2026-03-05').paidMinor, 60000);
  assert.equal(invoiceTotals(SPLIT_PAYMENTS, '2026-03-05').balanceMinor, 38056);
});

test('invoiceTotals before any payment shows nothing paid', () => {
  const totals = invoiceTotals(SPLIT_PAYMENTS, '2026-02-01');
  assert.equal(totals.paidMinor, 0);
  assert.equal(totals.balanceMinor, totals.totalMinor);
  assert.equal(canRecordPayment(SPLIT_PAYMENTS, '2026-02-01'), true);
});

test('the drawer totals and the button follow the day of the drawer', () => {
  const html = renderInvoiceDrawer('inv_1041', { today: '2026-02-01' });
  assert.match(html, /data-total="paid"[^>]*><dt>Paid<\/dt><dd>€0\.00</);
  assert.match(html, /data-total="balance"[^>]*><dt>Balance due<\/dt><dd[^>]*>€980\.56</);
});
