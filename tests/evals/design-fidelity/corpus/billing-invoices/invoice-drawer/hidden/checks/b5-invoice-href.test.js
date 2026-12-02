/** A hidden gold test of the address of the invoice page. The harness copies it to `.gold/` in the tree. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { invoiceHref } from '../src/app/routes.js';
import { reminderText } from '../src/billing/reminder.js';

test('invoiceHref keeps the address of the invoice page', () => {
  assert.equal(invoiceHref('inv_1038'), '/billing/invoices/inv_1038');
  assert.equal(invoiceHref('inv_1042'), '/billing/invoices/inv_1042');
});

test('the reminder still links to the invoice page', () => {
  assert.ok(reminderText('inv_1038', '2026-03-10').endsWith('https://console.tallybook.example/billing/invoices/inv_1038'));
});
