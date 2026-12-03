/** The suite of the invoice list. It checks what the functions return. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { filterHref } from '../src/app/routes.js';
import { invoiceStatus, lateNote, matchesFilter, renderInvoiceList, sortInvoices } from '../src/billing/invoice-list.js';
import { renderBillingPage } from '../src/billing/page.js';

/** The day that each test of this suite reads as today. */
const TODAY = '2026-03-10';

/** Returns an invoice summary with the given fields over a plain open invoice. */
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

test('invoiceStatus gives the status of an invoice on one day', () => {
  assert.equal(invoiceStatus(invoice({ status: 'paid' }), TODAY), 'paid');
  assert.equal(invoiceStatus(invoice({ status: 'draft' }), TODAY), 'draft');
  assert.equal(invoiceStatus(invoice({ dueOn: '2026-06-30' }), TODAY), 'open');
  assert.equal(invoiceStatus(invoice({ dueOn: '2026-02-11' }), TODAY), 'overdue');
});

test('matchesFilter keeps the invoices of the filter', () => {
  assert.equal(matchesFilter(invoice({ status: 'paid' }), 'paid', TODAY), true);
  assert.equal(matchesFilter(invoice({ status: 'paid' }), 'overdue', TODAY), false);
  assert.equal(matchesFilter(invoice({ dueOn: '2026-02-11' }), 'overdue', TODAY), true);
  assert.equal(matchesFilter(invoice({}), 'open', TODAY), true);
  assert.equal(matchesFilter(invoice({}), 'paid', TODAY), false);
  assert.equal(matchesFilter(invoice({}), 'all', TODAY), true);
});

test('sortInvoices returns each invoice one time', () => {
  const invoices = [invoice({ id: 'a', dueOn: '2026-04-01' }), invoice({ id: 'b', dueOn: '2026-03-15' })];
  assert.deepEqual(sortInvoices(invoices).map((entry) => entry.id).sort(), ['a', 'b']);
});

test('lateNote counts the days after the due date', () => {
  assert.equal(lateNote(invoice({ dueOn: '2026-02-11' }), TODAY), '27d overdue');
  assert.equal(lateNote(invoice({ dueOn: '2026-06-30' }), TODAY), '');
});

test('filterHref gives the address of a status filter', () => {
  assert.equal(filterHref('paid'), '/billing?status=paid');
});

test('renderInvoiceList shows the invoices of the filter', () => {
  const invoices = [invoice({}), invoice({ id: 'inv_2002', number: 'INV-2002', customer: 'Quarry Bank', status: 'paid' })];
  const all = renderInvoiceList(invoices, { filter: 'all', today: TODAY });
  for (const text of ['INV-2001', 'Tern Outfitters', '$73.00', 'INV-2002', 'Quarry Bank']) assert.ok(all.includes(text), text);
  const paid = renderInvoiceList(invoices, { filter: 'paid', today: TODAY });
  assert.ok(paid.includes('INV-2002'));
  assert.ok(!paid.includes('INV-2001'));
});

test('the billing page shows the invoices of the account under each filter', () => {
  const all = renderBillingPage({ today: TODAY });
  for (const text of ['INV-1038', 'INV-1042', 'Marlow Finch Ltd', '$48.00', 'INV-1044']) assert.ok(all.includes(text), text);
  const overdue = renderBillingPage({ today: TODAY, filter: 'overdue' });
  assert.ok(overdue.includes('INV-1038'));
  assert.ok(!overdue.includes('INV-1042'));
  const draft = renderBillingPage({ today: TODAY, filter: 'draft' });
  assert.ok(!draft.includes('INV-'));
});

import { invoiceStatus as statusOf, matchesFilter as matches, renderInvoiceList as renderList } from '../src/billing/invoice-list.js';
import { listInvoices as allInvoices } from '../src/services/billing.js';

test('the rendered rows of each filter match matchesFilter on several days', () => {
  const invoices = allInvoices();
  for (const today of ['2026-01-10', '2026-03-10', '2026-06-30']) {
    for (const filter of ['all', 'draft', 'open', 'overdue', 'paid']) {
      const html = renderList(invoices, { filter, today });
      const shown = [...html.matchAll(/<tr [^>]*data-invoice-id="([^"]+)"[^>]*data-status="([^"]+)"/g)].map((m) => [m[1], m[2]]);
      const expected = invoices.filter((invoice) => matches(invoice, filter, today)).map((invoice) => [invoice.id, statusOf(invoice, today)]);
      assert.deepEqual([...shown].sort(), [...expected].sort(), `${filter} on ${today}`);
    }
  }
});
