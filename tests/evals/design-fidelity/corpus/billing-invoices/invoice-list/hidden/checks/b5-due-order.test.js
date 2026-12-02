/** A hidden gold test of the order of the rows. The harness copies it to `.gold/` in the tree. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { renderInvoiceList, sortInvoices } from '../src/billing/invoice-list.js';

/** The day that each test reads as today. */
const TODAY = '2026-03-10';

/** Returns an invoice summary with the given fields over a plain open invoice. */
function invoice(fields) {
  return { id: 'inv_3001', number: 'INV-3001', customer: 'Brindle Works', issuedOn: '2025-11-03', dueOn: '2026-07-15', status: 'open', currency: 'USD', totalMinor: 5200, paidMinor: 0, ...fields };
}

/** Three invoices with three due dates, not in the order of the dates. */
const INVOICES = [
  invoice({ id: 'inv_c', number: 'INV-3003', dueOn: '2026-05-01' }),
  invoice({ id: 'inv_a', number: 'INV-3009', dueOn: '2026-03-12' }),
  invoice({ id: 'inv_b', number: 'INV-3001', dueOn: '2026-04-20' }),
];

test('sortInvoices puts the earliest due date first', () => {
  assert.deepEqual(sortInvoices(INVOICES).map((entry) => entry.id), ['inv_a', 'inv_b', 'inv_c']);
});

test('sortInvoices returns a new list and leaves its argument as it was', () => {
  const given = [...INVOICES];
  const sorted = sortInvoices(given);
  assert.notEqual(sorted, given);
  assert.deepEqual(given.map((entry) => entry.id), ['inv_c', 'inv_a', 'inv_b']);
});

test('the rows of the list are in the order of the due dates', () => {
  const html = renderInvoiceList(INVOICES, { filter: 'all', today: TODAY });
  const places = ['INV-3009', 'INV-3001', 'INV-3003'].map((number) => html.indexOf(number));
  assert.ok(places.every((place) => place >= 0));
  assert.deepEqual([...places].sort((left, right) => left - right), places);
});
