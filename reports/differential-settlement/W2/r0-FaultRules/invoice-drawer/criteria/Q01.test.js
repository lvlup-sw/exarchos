/** Q01: the print view of the billing page holds no drawer when the address names an invoice. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { respond } from '../src/app/console.js';
import { renderBillingPage } from '../src/billing/page.js';

const TODAY = '2026-03-10';
const INVOICE = 'inv_1038';

/** Asserts that a page holds no trace of the drawer of any invoice. */
function assertNoDrawer(html, where) {
  assert.ok(!html.includes('data-region="invoice-detail"'), `${where}: the print view holds no invoice-detail region`);
  assert.ok(!html.includes('data-region="invoice-lines"'), `${where}: the print view holds no line table of the drawer`);
  assert.ok(!html.includes('data-kit="drawer"'), `${where}: the print view holds no drawer element`);
  assert.ok(!html.includes('data-state="not-found"'), `${where}: the print view holds no not-found drawer text`);
  assert.ok(!html.includes('Cross-dock handling'), `${where}: the print view holds no line of the invoice`);
  assert.ok(!html.includes('Pallet storage, February'), `${where}: the print view holds no line of the invoice`);
}

test('the screen view with the same address holds the drawer, so the condition holds', () => {
  const html = renderBillingPage({ today: TODAY, invoice: INVOICE });
  assert.ok(html.includes('data-region="invoice-detail"'), 'the screen view of an address that names an invoice holds the drawer');
  assert.ok(html.includes('Cross-dock handling'), 'the screen view shows the lines of the invoice');
});

test('the print view of the page holds no drawer when the address names an invoice', () => {
  const html = renderBillingPage({ today: TODAY, print: true, invoice: INVOICE });
  assert.ok(html.includes('billing--print'), 'the page is the print view');
  assert.ok(html.includes('data-region="statement"'), 'the print view keeps the Statement section');
  assertNoDrawer(html, 'renderBillingPage');
});

test('the print view of the console response holds no drawer when the address names an invoice', () => {
  const html = respond('/billing', '?print=1&invoice=inv_1038', TODAY);
  assert.ok(html.includes('billing--print'), 'the response is the print view');
  assertNoDrawer(html, 'respond');
});
