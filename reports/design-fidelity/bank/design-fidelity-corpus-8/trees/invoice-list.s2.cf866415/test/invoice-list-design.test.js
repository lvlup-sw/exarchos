/** The suite of the design of the invoice list: the decisions, the callouts and the markup contract. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { filterHref } from '../src/app/routes.js';
import { invoiceStatus, lateNote, matchesFilter, renderInvoiceList, sortInvoices } from '../src/billing/invoice-list.js';
import { renderBillingPage } from '../src/billing/page.js';
import { listInvoices } from '../src/services/billing.js';

/** The day that each test of this suite reads as today. */
const TODAY = '2026-03-10';

/** Returns the invoice ids of the rows of a list, in the order of the rows. */
function rowIds(html) {
  return [...html.matchAll(/<tr data-invoice-id="([^"]+)"/g)].map((match) => match[1]);
}

/** Returns the invoice of the account with one id. */
function account(id) {
  return listInvoices().find((invoice) => invoice.id === id);
}

test('an open invoice is overdue from the day after its due date', () => {
  assert.equal(invoiceStatus(account('inv_1041'), '2026-03-09'), 'open');
  assert.equal(invoiceStatus(account('inv_1041'), TODAY), 'overdue');
  assert.equal(invoiceStatus(account('inv_1035'), TODAY), 'paid');
  assert.equal(invoiceStatus(account('inv_1030'), TODAY), 'void');
});

test('Open includes overdue, and void shows under no filter', () => {
  assert.equal(matchesFilter(account('inv_1038'), 'open', TODAY), true);
  assert.equal(matchesFilter(account('inv_1042'), 'overdue', TODAY), false);
  for (const filter of ['all', 'draft', 'open', 'overdue', 'paid', 'void', 'nonsense', undefined]) {
    assert.equal(matchesFilter(account('inv_1030'), filter, TODAY), false, String(filter));
  }
});

test('the rows are in the order of due date and then of invoice number', () => {
  const invoices = listInvoices().reverse();
  const before = invoices.map((invoice) => invoice.id);
  const sorted = sortInvoices(invoices).map((invoice) => invoice.id);
  assert.deepEqual(sorted, ['inv_1030', 'inv_1035', 'inv_1038', 'inv_1041', 'inv_1042', 'inv_1043', 'inv_1044']);
  assert.deepEqual(invoices.map((invoice) => invoice.id), before);
  const pair = [{ number: 'INV-1000', dueOn: '2026-04-01' }, { number: 'INV-999', dueOn: '2026-04-01' }];
  assert.deepEqual(sortInvoices(pair).map((invoice) => invoice.number), ['INV-999', 'INV-1000']);
});

test('the late note stops at 90 days', () => {
  assert.equal(lateNote(account('inv_1041'), TODAY), '1d overdue');
  assert.equal(lateNote(account('inv_1038'), '2026-05-12'), '90d overdue');
  assert.equal(lateNote(account('inv_1038'), '2026-05-13'), '90d+ overdue');
  assert.equal(lateNote(account('inv_1035'), TODAY), '');
  assert.equal(lateNote(account('inv_1042'), '2026-03-20'), '');
});

test('filterHref gives the plain address for all', () => {
  assert.equal(filterHref('all'), '/billing');
  assert.equal(filterHref('overdue'), '/billing?status=overdue');
});

test('the list follows the markup contract', () => {
  const html = renderInvoiceList(listInvoices(), { filter: 'all', today: TODAY });
  assert.deepEqual(rowIds(html), ['inv_1035', 'inv_1038', 'inv_1041', 'inv_1042', 'inv_1043', 'inv_1044']);
  assert.ok(html.startsWith('<div class="invoice-list" data-region="invoices">'));
  assert.ok(html.includes('data-region="invoice-filters"'));
  assert.deepEqual([...html.matchAll(/<th scope="col" data-col="([a-z]+)">([^<]+)</g)].map((match) => `${match[1]}:${match[2]}`), [
    'number:Invoice',
    'customer:Customer',
    'due:Due',
    'status:Status',
    'amount:Amount',
  ]);
  assert.ok(html.includes('<tr data-invoice-id="inv_1038" data-status="overdue"><td data-col="number"><a class="invoice-list__link" href="/billing/invoices/inv_1038">INV-1038</a></td>'));
  assert.ok(html.includes('<td data-col="due">11 Feb 2026 <span class="invoice-list__note">27d overdue</span></td>'));
  assert.ok(html.includes('data-tone="danger">Overdue</span>'));
  assert.ok(html.includes('<td data-col="amount">€980.56</td>'));
  assert.ok(html.includes('<td data-col="amount">¥1,188,000</td>'));
  assert.ok(!html.includes('style'));
});

test('the filter bar has five chips and one selected chip', () => {
  const html = renderInvoiceList(listInvoices(), { filter: 'overdue', today: TODAY });
  const chips = [...html.matchAll(/<a class="tk-chip" data-kit="chip" href="([^"]+)"( aria-current="true")?>([^<]+)<\/a>/g)];
  assert.deepEqual(chips.map((match) => match[3]), ['All', 'Draft', 'Open', 'Overdue', 'Paid']);
  assert.deepEqual(chips.map((match) => match[1]), ['/billing', '/billing?status=draft', '/billing?status=open', '/billing?status=overdue', '/billing?status=paid']);
  assert.deepEqual(chips.filter((match) => match[2] !== undefined).map((match) => match[3]), ['Overdue']);
  assert.deepEqual(rowIds(html), ['inv_1038', 'inv_1041']);
  assert.deepEqual(rowIds(renderInvoiceList(listInvoices(), { filter: 'open', today: TODAY })), ['inv_1038', 'inv_1041', 'inv_1042', 'inv_1043']);
});

test('a filter that is missing or unknown shows All', () => {
  const all = renderInvoiceList(listInvoices(), { filter: 'all', today: TODAY });
  for (const filter of [undefined, null, '', 'void', 'OPEN', 'constructor', 7]) {
    assert.equal(renderInvoiceList(listInvoices(), { filter, today: TODAY }), all, String(filter));
  }
});

test('the empty state shows in place of the table', () => {
  const html = renderInvoiceList(listInvoices(), { filter: 'draft', today: TODAY });
  assert.ok(html.includes('<div class="invoice-list__empty" data-state="empty"><div class="tk-empty" data-kit="empty" role="status">'));
  assert.ok(html.includes('No invoices'));
  assert.ok(html.includes('No invoice has this status.'));
  assert.ok(!html.includes('<table'));
  assert.ok(html.includes('aria-current="true">Draft</a>'));
});

test('the print view keeps the statement table, and the screen shows the list in the Statement section', () => {
  const print = renderBillingPage({ today: TODAY, print: true, filter: 'paid' });
  assert.ok(print.includes('id="statement-table"'));
  assert.ok(!print.includes('data-region="invoices"'));
  const screen = renderBillingPage({ today: TODAY });
  assert.ok(!screen.includes('id="statement-table"'));
  assert.match(
    screen,
    /<section id="billing-statement" class="billing__statement" data-region="statement" aria-labelledby="billing-statement-title">\n<h2 id="billing-statement-title" class="billing__heading">Statement<\/h2>\n<div class="invoice-list" data-region="invoices">/,
  );
  assert.ok(!screen.includes('INV-1030'));
});

test('each declaration of the billing styles takes its colours and its lengths from tokens', () => {
  const css = readFileSync(new URL('../src/billing/billing.css', import.meta.url), 'utf8');
  const tokens = readFileSync(new URL('../src/tokens.css', import.meta.url), 'utf8');
  for (const match of css.matchAll(/^\s+([a-z-]+):\s*([^;]+);$/gm)) {
    const value = match[2].replace(/var\(--[a-z0-9-]+\)/g, '');
    assert.ok(!/#[0-9a-f]{3,8}\b|\d(px|rem|em|pt)\b|rgb|hsl/i.test(value), match[0]);
  }
  for (const match of css.matchAll(/var\((--[a-z0-9-]+)\)/g)) assert.ok(tokens.includes(`${match[1]}:`), match[1]);
});
