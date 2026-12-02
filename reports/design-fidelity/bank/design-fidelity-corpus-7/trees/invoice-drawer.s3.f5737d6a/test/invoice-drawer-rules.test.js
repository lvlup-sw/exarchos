/** The suite of the rules of the invoice drawer: the amounts, the states, the addresses and the page. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { drawerHref, invoiceHref } from '../src/app/routes.js';
import { canRecordPayment, invoiceTotals, renderInvoiceDrawer, taxLabel } from '../src/billing/invoice-drawer.js';
import { renderBillingPage } from '../src/billing/page.js';
import { getInvoice } from '../src/services/billing.js';

/** The day that each test of this suite reads as today. */
const TODAY = '2026-03-10';

/** The start tag of a list row that carries `aria-current`. */
const CURRENT_ROW = /<tr [^>]*aria-current="true"[^>]*>/g;

/** Returns an open invoice with the given fields over a stored invoice. */
function invoice(fields) {
  return { ...getInvoice('inv_1042'), ...fields };
}

test('the tax is taken one time on the subtotal, and a half rounds up', () => {
  const lines = [
    { description: 'A', quantity: 1, unitMinor: 50 },
    { description: 'B', quantity: 1, unitMinor: 50 },
  ];
  assert.equal(invoiceTotals(invoice({ lines, taxRateBps: 1000 })).taxMinor, 10);
  assert.equal(invoiceTotals(invoice({ lines, taxRateBps: 50 })).taxMinor, 1);
});

test('the balance due is never below 0', () => {
  const payments = [{ paidOn: '2026-03-01', amountMinor: 9000 }];
  const totals = invoiceTotals(invoice({ payments }));
  assert.equal(totals.paidMinor, 9000);
  assert.equal(totals.balanceMinor, 0);
  assert.equal(canRecordPayment(invoice({ payments })), false);
});

test('only an open invoice takes a payment', () => {
  assert.equal(canRecordPayment(invoice({})), true);
  for (const status of ['draft', 'paid', 'void']) assert.equal(canRecordPayment(invoice({ status })), false, status);
});

test('the tax label has no zero at its end', () => {
  assert.deepEqual([850, 1900, 0, 1000].map(taxLabel), ['Tax (8.5%)', 'Tax (19%)', 'Tax (0%)', 'Tax (10%)']);
});

test('the addresses keep the status filter', () => {
  assert.equal(drawerHref('inv_1038', 'overdue'), '/billing?status=overdue&invoice=inv_1038');
  assert.equal(invoiceHref('inv_1038'), '/billing/invoices/inv_1038');
  assert.ok(renderInvoiceDrawer('inv_1038', { today: TODAY, filter: 'overdue' }).includes('href="/billing?status=overdue"'));
  assert.ok(renderBillingPage({ today: TODAY, filter: 'overdue' }).includes('href="/billing?status=overdue&amp;invoice=inv_1038"'));
});

test('only an overdue invoice has a banner', () => {
  assert.ok(renderInvoiceDrawer('inv_1038', { today: TODAY }).includes('27d overdue'));
  assert.ok(!renderInvoiceDrawer('inv_1042', { today: TODAY }).includes('data-kit="banner"'));
});

test('an id of no invoice gives a drawer with no table and no button', () => {
  const html = renderInvoiceDrawer('inv_0000', { today: TODAY });
  for (const text of ['Invoice not found', 'data-state="not-found"', 'This invoice does not exist.']) assert.ok(html.includes(text), text);
  for (const text of ['<table', '<button', 'data-region="invoice-detail"']) assert.ok(!html.includes(text), text);
});

test('the page marks the open row, and shows no drawer in print or with no invoice', () => {
  const open = renderBillingPage({ today: TODAY, invoice: 'inv_1038' });
  assert.equal(open.match(CURRENT_ROW).length, 1);
  assert.ok(open.includes('<tr data-invoice-id="inv_1038" data-status="overdue" aria-current="true">'));
  assert.ok(open.indexOf('data-kit="drawer"') > open.indexOf('data-region="statement"'));
  for (const options of [{}, { print: true, invoice: 'inv_1038' }]) {
    const html = renderBillingPage({ today: TODAY, ...options });
    assert.ok(!html.includes('data-kit="drawer"'));
    assert.equal(html.match(CURRENT_ROW), null);
  }
});
