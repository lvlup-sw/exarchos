/** The suite of the billing page, of the CSV statement and of the addresses. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { respond } from '../src/app/console.js';
import { invoiceHref, parseBillingQuery } from '../src/app/routes.js';
import { exportStatementCsv } from '../src/billing/export.js';
import { renderBillingPage } from '../src/billing/page.js';

test('the billing page shows the summary figures', () => {
  const html = renderBillingPage({ today: '2026-03-10' });
  for (const text of ['Billing', 'Open invoices', 'Next due date', 'Last payment']) assert.ok(html.includes(text), text);
});

test('the CSV statement has one line for each invoice record', () => {
  const lines = exportStatementCsv('2026-03-10').split('\n');
  assert.equal(lines[0], 'Invoice,Customer,Due,State,Amount');
  assert.equal(lines.length, 8);
  assert.ok(lines.some((line) => line.startsWith('INV-1042,Marlow Finch Ltd,')));
});

test('the addresses of the billing area', () => {
  assert.equal(invoiceHref('inv_1042'), '/billing/invoices/inv_1042');
  assert.deepEqual(parseBillingQuery('?status=paid'), { print: false, filter: 'paid' });
  assert.deepEqual(parseBillingQuery('?print=1'), { print: true, filter: 'all' });
});

test('the console answers the billing address and no unknown address', () => {
  assert.ok(respond('/billing', '', '2026-03-10').includes('Billing'));
  assert.equal(respond('/nowhere'), null);
});

test('the summary panel shows the count of overdue invoices next to the open count', () => {
  const html = renderBillingPage({ today: '2026-03-10' });
  const panel = html.slice(html.indexOf('data-region="summary"'), html.indexOf('data-region="statement"'));
  assert.ok(panel.indexOf('Open invoices') < panel.indexOf('Overdue invoices'));
  const entry = /Overdue invoices<\/dt><dd>(.*?)<\/dd>/.exec(panel);
  assert.ok(entry !== null && entry[1].includes('badge'));
  const rows = html.match(/data-status="overdue"/g) ?? [];
  assert.ok(entry[1].includes(`>${rows.length}<`));
});
