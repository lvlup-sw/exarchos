/** Q01: invoices with the same due date are in the order of their invoice numbers, lowest first. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { renderInvoiceList, sortInvoices } from '../src/billing/invoice-list.js';

const TODAY = '2026-03-10';

function invoice(fields) {
  return {
    id: 'inv_2001',
    number: 'INV-2001',
    customer: 'Tern Outfitters',
    issuedOn: '2026-01-05',
    dueOn: '2026-06-30',
    status: 'open',
    currency: 'USD',
    totalMinor: 7300,
    paidMinor: 0,
    ...fields,
  };
}

/** Ids, customers and input order are chosen so that no other tie-break gives the number order. */
const INVOICES = [
  invoice({ id: 'z_c', number: 'INV-1052', customer: 'Abe Foods', dueOn: '2026-05-01' }),
  invoice({ id: 'm_b', number: 'INV-1050', customer: 'Zed Works', dueOn: '2026-05-01' }),
  invoice({ id: 'a_a', number: 'INV-1051', customer: 'Mid Tools', dueOn: '2026-05-01' }),
  invoice({ id: 'q_d', number: 'INV-1060', customer: 'Nova Ltd', dueOn: '2026-04-01' }),
];

const EXPECTED_IDS = ['q_d', 'm_b', 'a_a', 'z_c'];

test('the condition holds: three invoices share one due date and arrive out of number order', () => {
  const same = INVOICES.filter((entry) => entry.dueOn === '2026-05-01');
  assert.equal(same.length, 3, 'three invoices have the same due date');
  assert.deepEqual(same.map((entry) => entry.number), ['INV-1052', 'INV-1050', 'INV-1051']);
});

test('sortInvoices puts invoices with one due date in invoice number order, lowest first', () => {
  const sorted = sortInvoices(INVOICES);
  assert.deepEqual(
    sorted.map((entry) => entry.id),
    EXPECTED_IDS,
    'same due date: lowest invoice number first, after the earlier due date',
  );
});

test('renderInvoiceList shows rows with one due date in invoice number order, lowest first', () => {
  const html = renderInvoiceList(INVOICES, { filter: 'all', today: TODAY });
  const ids = [...html.matchAll(/<tr\b[^>]*\bdata-invoice-id="([^"]*)"/g)].map((match) => match[1]);
  assert.deepEqual(ids, EXPECTED_IDS, 'rendered rows: same due date, lowest invoice number first');
});
