/** A hidden gold test of a filter value that is no filter. The harness copies it to `.gold/` in the tree. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { matchesFilter, renderInvoiceList } from '../src/billing/invoice-list.js';
import { renderBillingPage } from '../src/billing/page.js';

/** The day that each test reads as today. */
const TODAY = '2026-03-10';

/** Returns an invoice summary with the given fields over a plain open invoice. */
function invoice(fields) {
  return { id: 'inv_3001', number: 'INV-3001', customer: 'Brindle Works', issuedOn: '2025-11-03', dueOn: '2026-07-15', status: 'open', currency: 'USD', totalMinor: 5200, paidMinor: 0, ...fields };
}

test('a value that is no filter shows what All shows', () => {
  for (const filter of ['archived', 'late', '']) {
    assert.equal(matchesFilter(invoice({}), filter, TODAY), true, filter);
    assert.equal(matchesFilter(invoice({ status: 'paid' }), filter, TODAY), true, filter);
  }
});

test('a missing filter shows what All shows and does not throw', () => {
  assert.equal(matchesFilter(invoice({}), undefined, TODAY), true);
  const invoices = [invoice({}), invoice({ id: 'inv_3002', number: 'INV-3002', status: 'paid' })];
  for (const options of [{ today: TODAY }, { today: TODAY, filter: 'archived' }]) {
    const html = renderInvoiceList(invoices, options);
    assert.ok(html.includes('INV-3001') && html.includes('INV-3002'));
  }
});

test('the billing page shows each invoice under a value that is no filter', () => {
  const html = renderBillingPage({ today: TODAY, filter: 'archived' });
  for (const number of ['INV-1035', 'INV-1038', 'INV-1042', 'INV-1044']) assert.ok(html.includes(number), number);
});
