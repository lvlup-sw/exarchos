/** Q12: the Open filter shows the invoices that are overdue also. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { matchesFilter, renderInvoiceList, invoiceStatus } from '../src/billing/invoice-list.js';
import { renderBillingPage } from '../src/billing/page.js';

const TODAY = '2026-03-10';

const OVERDUE = {
  id: 'inv_2001',
  number: 'INV-2001',
  customer: 'Tern Outfitters',
  issuedOn: '2026-01-05',
  dueOn: '2026-02-11',
  status: 'open',
  currency: 'USD',
  totalMinor: 7300,
  paidMinor: 0,
};
const NOT_LATE = { ...OVERDUE, id: 'inv_2002', number: 'INV-2002', customer: 'Quarry Bank', dueOn: '2026-06-30' };

/** Returns the ids of the rows in the rendered list. */
function rowIds(html) {
  return [...html.matchAll(/<tr\b[^>]*\bdata-invoice-id="([^"]*)"/g)].map((m) => m[1]);
}

test('Q12 the condition holds: the invoice is overdue on the day', () => {
  assert.equal(invoiceStatus(OVERDUE, TODAY), 'overdue', 'the invoice of this test is overdue');
  assert.equal(invoiceStatus(NOT_LATE, TODAY), 'open', 'the other invoice is open and not late');
});

test('Q12 matchesFilter: the Open filter matches an overdue invoice', () => {
  assert.equal(matchesFilter(OVERDUE, 'open', TODAY), true, 'the Open filter shows an overdue invoice');
  assert.equal(matchesFilter(NOT_LATE, 'open', TODAY), true, 'the Open filter shows an open invoice');
  assert.equal(matchesFilter(OVERDUE, 'overdue', TODAY), true, 'the Overdue filter still shows it');
});

test('Q12 renderInvoiceList: the Open filter lists the overdue row', () => {
  const html = renderInvoiceList([OVERDUE, NOT_LATE], { filter: 'open', today: TODAY });
  const ids = rowIds(html);
  assert.ok(ids.includes('inv_2001'), 'the Open filter shows the overdue invoice row');
  assert.ok(ids.includes('inv_2002'), 'the Open filter shows the open invoice row');
  const row = html.match(/<tr\b[^>]*\bdata-invoice-id="inv_2001"[^>]*>/);
  assert.ok(row && /data-status="overdue"/.test(row[0]), 'the overdue row keeps the status overdue');
});

test('Q12 billing page: the Open filter shows overdue INV-1038 and INV-1041', () => {
  const html = renderBillingPage({ today: TODAY, filter: 'open' });
  const ids = rowIds(html);
  assert.ok(ids.includes('inv_1038'), 'the Open filter shows overdue INV-1038');
  assert.ok(ids.includes('inv_1041'), 'the Open filter shows overdue INV-1041');
  assert.ok(ids.includes('inv_1042'), 'the Open filter shows open INV-1042');
});
