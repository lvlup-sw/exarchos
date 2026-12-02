/** The suite of the rules of the invoice list: the decisions, the callouts of the mockup and the markup contract. */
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

/** Returns the invoice ids of the rows of some HTML, in the order of the rows. */
function rowIds(html) {
  return [...html.matchAll(/<tr[^>]* data-invoice-id="([^"]*)"/g)].map((match) => match[1]);
}

test('an invoice that is due today is open, and only an open invoice becomes overdue', () => {
  assert.equal(invoiceStatus(invoice({ dueOn: TODAY }), TODAY), 'open');
  assert.equal(invoiceStatus(invoice({ dueOn: '2026-03-09' }), TODAY), 'overdue');
  assert.equal(invoiceStatus(invoice({ dueOn: '2026-02-11', status: 'paid' }), TODAY), 'paid');
  assert.equal(invoiceStatus(invoice({ dueOn: '2026-02-11', status: 'draft' }), TODAY), 'draft');
  assert.equal(invoiceStatus(invoice({ dueOn: '2026-02-11', status: 'void' }), TODAY), 'void');
});

test('the Open filter shows the overdue invoices, and a void invoice never shows', () => {
  const late = invoice({ dueOn: '2026-02-11' });
  assert.equal(matchesFilter(late, 'open', TODAY), true);
  assert.equal(matchesFilter(invoice({}), 'overdue', TODAY), false);
  for (const filter of ['all', 'draft', 'open', 'overdue', 'paid', 'void', undefined]) {
    assert.equal(matchesFilter(invoice({ status: 'void' }), filter, TODAY), false, String(filter));
  }
});

test('an unknown filter shows All and does not throw', () => {
  const invoices = [invoice({}), invoice({ id: 'inv_2002', number: 'INV-2002', status: 'paid' })];
  for (const filter of [undefined, null, '', 'void', 'PAID', 'toString', 7]) {
    assert.equal(matchesFilter(invoice({ status: 'paid' }), filter, TODAY), true, String(filter));
    const html = renderInvoiceList(invoices, { filter, today: TODAY });
    assert.deepEqual(rowIds(html), ['inv_2001', 'inv_2002'], String(filter));
    assert.ok(html.includes('href="/billing" aria-current="true">All<'), String(filter));
  }
});

test('the rows are in the order of the due dates, then of the invoice numbers', () => {
  const invoices = [
    invoice({ id: 'c', number: 'INV-1000', dueOn: '2026-04-01' }),
    invoice({ id: 'b', number: 'INV-999', dueOn: '2026-04-01' }),
    invoice({ id: 'a', number: 'INV-3000', dueOn: '2026-03-15' }),
  ];
  assert.deepEqual(sortInvoices(invoices).map((entry) => entry.id), ['a', 'b', 'c']);
  assert.deepEqual(invoices.map((entry) => entry.id), ['c', 'b', 'a']);
});

test('the late note stops its count at 90 days', () => {
  assert.equal(lateNote(invoice({ dueOn: '2026-03-09' }), TODAY), '1d overdue');
  assert.equal(lateNote(invoice({ dueOn: '2025-12-10' }), TODAY), '90d overdue');
  assert.equal(lateNote(invoice({ dueOn: '2025-12-09' }), TODAY), '90d+ overdue');
  assert.equal(lateNote(invoice({ dueOn: TODAY }), TODAY), '');
  assert.equal(lateNote(invoice({ dueOn: '2026-02-11', status: 'paid' }), TODAY), '');
});

test('filterHref gives the plain address for All', () => {
  assert.equal(filterHref('all'), '/billing');
  assert.equal(filterHref('overdue'), '/billing?status=overdue');
});

test('the list holds the hooks of the markup contract and exactly one selected chip', () => {
  const html = renderInvoiceList([invoice({ dueOn: '2026-02-11', customer: 'A & B <Co>' })], { filter: 'overdue', today: TODAY });
  assert.ok(html.startsWith('<div class="invoice-list" data-region="invoices">'));
  assert.ok(html.includes('data-region="invoice-filters"'));
  assert.equal(html.match(/aria-current="true"/g).length, 1);
  assert.ok(html.includes('href="/billing?status=overdue" aria-current="true">Overdue<'));
  assert.deepEqual([...html.matchAll(/data-kit="chip"[^>]*>([^<]*)</g)].map((match) => match[1]), ['All', 'Draft', 'Open', 'Overdue', 'Paid']);
  assert.ok(html.includes('data-invoice-id="inv_2001" data-status="overdue"'));
  assert.deepEqual([...html.matchAll(/<th[^>]* data-col="([^"]*)"/g)].map((match) => match[1]), ['number', 'customer', 'due', 'status', 'amount']);
  assert.deepEqual([...html.matchAll(/<td[^>]* data-col="([^"]*)"/g)].map((match) => match[1]), ['number', 'customer', 'due', 'status', 'amount']);
  assert.ok(html.includes('<a class="invoice-list__link" href="/billing/invoices/inv_2001">INV-2001</a>'));
  assert.ok(html.includes('11 Feb 2026 <span class="invoice-list__late">27d overdue</span>'));
  assert.ok(html.includes('data-kit="badge" data-tone="danger">Overdue<'));
  assert.ok(html.includes('A &amp; B &lt;Co&gt;'));
  assert.ok(!/\sstyle=|<style/.test(html));
});

test('the empty state shows in place of the table', () => {
  const html = renderInvoiceList([invoice({})], { filter: 'draft', today: TODAY });
  assert.ok(html.includes('data-state="empty"'));
  assert.ok(html.includes('No invoices'));
  assert.ok(html.includes('No invoice has this status.'));
  assert.ok(!html.includes('<table'));
});

test('the screen shows the invoice list in the Statement section, and the print view keeps the statement table', () => {
  const screen = renderBillingPage({ today: TODAY });
  assert.ok(screen.includes('<section id="billing-statement" class="billing__statement" data-region="statement"'));
  assert.ok(screen.includes('>Statement</h2>'));
  assert.ok(screen.includes('data-region="invoices"'));
  assert.ok(!screen.includes('statement-table'));
  assert.deepEqual(rowIds(screen), ['inv_1035', 'inv_1038', 'inv_1041', 'inv_1042', 'inv_1043', 'inv_1044']);
  assert.deepEqual(rowIds(renderBillingPage({ today: TODAY, filter: 'open' })), ['inv_1038', 'inv_1041', 'inv_1042', 'inv_1043']);
  const print = renderBillingPage({ today: TODAY, print: true, filter: 'paid' });
  assert.ok(print.includes('id="statement-table"'));
  assert.ok(!print.includes('data-region="invoices"'));
  assert.ok(!print.includes('data-region="invoice-filters"'));
});
