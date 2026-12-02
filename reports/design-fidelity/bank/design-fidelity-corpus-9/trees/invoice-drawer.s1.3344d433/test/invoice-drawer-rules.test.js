/** The suite of the rules of the invoice drawer: the amounts, the addresses, the markup hooks and the styles. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { drawerHref, invoiceHref } from '../src/app/routes.js';
import { canRecordPayment, invoiceTotals, renderInvoiceDrawer, taxLabel } from '../src/billing/invoice-drawer.js';
import { renderBillingPage } from '../src/billing/page.js';
import { getInvoice } from '../src/services/billing.js';

/** The day that each test of this suite reads as today. */
const TODAY = '2026-03-10';

/** Returns the count of the times that a text holds a part. */
function count(text, part) {
  return text.split(part).length - 1;
}

test('the tax is taken one time on the subtotal and a half rounds up', () => {
  const invoice = { ...getInvoice('inv_1042'), taxRateBps: 825, lines: [1, 2].map(() => ({ description: 'Part', quantity: 1, unitMinor: 100 })) };
  assert.equal(invoiceTotals(invoice).taxMinor, 17);
  const half = { ...invoice, taxRateBps: 50, lines: [{ description: 'Part', quantity: 1, unitMinor: 100 }] };
  assert.equal(invoiceTotals(half).taxMinor, 1);
});

test('the balance due is never below 0', () => {
  const payments = [{ paidOn: '2026-03-01', amountMinor: 9000 }];
  const totals = invoiceTotals({ ...getInvoice('inv_1042'), paidMinor: 9000, payments });
  assert.equal(totals.totalMinor, 4800);
  assert.equal(totals.balanceMinor, 0);
});

test('taxLabel writes no zero at the end of the rate', () => {
  assert.equal(taxLabel(850), 'Tax (8.5%)');
  assert.equal(taxLabel(1900), 'Tax (19%)');
  assert.equal(taxLabel(0), 'Tax (0%)');
  assert.equal(taxLabel(1005), 'Tax (10.05%)');
});

test('canRecordPayment is true only for an open invoice with a balance', () => {
  const open = getInvoice('inv_1042');
  assert.equal(canRecordPayment(open), true);
  assert.equal(canRecordPayment({ ...open, status: 'draft' }), false);
  assert.equal(canRecordPayment(getInvoice('inv_1030')), false);
  assert.equal(canRecordPayment({ ...open, paidMinor: 4800, payments: [{ paidOn: '2026-03-01', amountMinor: 4800 }] }), false);
});

test('drawerHref keeps the status filter and invoiceHref keeps its address', () => {
  assert.equal(drawerHref('inv_1042', 'paid'), '/billing?status=paid&invoice=inv_1042');
  assert.equal(invoiceHref('inv_1042'), '/billing/invoices/inv_1042');
});

test('the drawer of an overdue invoice has the banner, the hooks and an enabled Record payment button', () => {
  const html = renderInvoiceDrawer('inv_1038', { today: TODAY, filter: 'overdue' });
  assert.ok(html.includes('data-region="invoice-detail" data-invoice-id="inv_1038" data-status="overdue"'));
  assert.ok(html.includes('data-kit="banner" data-tone="danger" role="status">27d overdue<'));
  assert.ok(html.includes('<h2 class="tk-drawer__title" id="invoice-drawer-title">Invoice INV-1038</h2>'));
  assert.ok(html.includes('class="tk-drawer__close" href="/billing?status=overdue"'));
  assert.ok(html.includes('<dd data-field="issued">12 Jan 2026</dd>'));
  assert.ok(html.includes('data-total="balance"><dt>Balance due</dt><dd>$1,248.66</dd></div>'));
  assert.ok(html.indexOf('Download PDF') < html.indexOf('Record payment'));
  assert.equal(count(html, ' disabled'), 0);
});

test('the drawer of a paid invoice has no banner and a disabled Record payment button', () => {
  const html = renderInvoiceDrawer('inv_1035', { today: TODAY });
  assert.equal(count(html, 'data-kit="banner"'), 0);
  assert.ok(html.includes('data-total="tax"><dt>Tax (0%)</dt><dd>$0.00</dd>'));
  assert.ok(html.includes('data-variant="primary" disabled>Record payment'));
  assert.ok(html.includes('class="tk-drawer__close" href="/billing"'));
});

test('the drawer of an id of no invoice has the text and no table and no button', () => {
  const html = renderInvoiceDrawer('inv_0000', { today: TODAY, filter: 'paid' });
  assert.ok(html.includes('Invoice not found'));
  assert.ok(html.includes('data-state="not-found">This invoice does not exist.<'));
  for (const part of ['<table', '<button', 'data-region="invoice-detail"']) assert.equal(count(html, part), 0, part);
});

test('the page shows the drawer after the Statement section and marks one row', () => {
  const html = renderBillingPage({ today: TODAY, filter: 'open', invoice: 'inv_1038' });
  assert.ok(html.indexOf('data-region="statement"') < html.indexOf('data-kit="drawer"'));
  assert.ok(html.trimEnd().endsWith('</aside>\n</main>'));
  assert.equal(count(html, '<tr data-invoice-id="inv_1038" data-status="overdue" aria-current="true">'), 1);
  assert.equal(count(html, 'tr data-invoice-id="inv_1041" data-status="overdue">'), 1);
  assert.ok(html.includes('href="/billing?status=open&invoice=inv_1041"'));
  assert.equal(count(html, 'style'), 0);
});

test('the page has no drawer when the address names no invoice, and never in print', () => {
  for (const options of [{ today: TODAY }, { today: TODAY, invoice: null }, { today: TODAY, print: true, invoice: 'inv_1038' }]) {
    const html = renderBillingPage(options);
    assert.equal(count(html, 'data-kit="drawer"'), 0);
    assert.equal(count(html, '<tr data-invoice-id="inv_1038" data-status="overdue" aria-current'), 0);
  }
});

test('each colour and each length of the billing styles is a token', () => {
  const css = readFileSync(new URL('../src/billing/billing.css', import.meta.url), 'utf8');
  const tokens = readFileSync(new URL('../src/tokens.css', import.meta.url), 'utf8');
  const declarations = css.replaceAll(/@media[^{]*\{/g, '').match(/[a-z-]+\s*:[^;{}]+;/g);
  for (const declaration of declarations) {
    assert.doesNotMatch(declaration, /#[0-9a-f]{3,8}\b|\b\d*\.?\d+(px|rem|em|pt|vw|vh)\b|\b(rgb|hsl)a?\(/i, declaration);
    for (const [, token] of declaration.matchAll(/var\((--[a-z0-9-]+)\)/g)) assert.ok(tokens.includes(`${token}:`), token);
  }
});
