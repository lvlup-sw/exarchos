/** The suite of the billing page, of the CSV statement and of the addresses. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { respond } from '../src/app/console.js';
import { parseBillingQuery } from '../src/app/routes.js';
import { exportStatementCsv } from '../src/billing/export.js';
import { renderBillingPage } from '../src/billing/page.js';
import { reminderText } from '../src/billing/reminder.js';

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

test('the options that the router reads from the address', () => {
  assert.deepEqual(parseBillingQuery('?status=paid'), { print: false, filter: 'paid', invoice: null });
  assert.deepEqual(parseBillingQuery('?print=1'), { print: true, filter: 'all', invoice: null });
  assert.deepEqual(parseBillingQuery('?invoice=inv_1042'), { print: false, filter: 'all', invoice: 'inv_1042' });
});

test('the reminder names the invoice and its late note', () => {
  const text = reminderText('inv_1038', '2026-03-10');
  assert.ok(text.includes('INV-1038'));
  assert.ok(text.includes('27d overdue'));
  assert.equal(reminderText('inv_1042', '2026-03-10'), null);
});

test('the console answers the billing address and no unknown address', () => {
  assert.ok(respond('/billing', '', '2026-03-10').includes('Billing'));
  assert.equal(respond('/nowhere'), null);
});
