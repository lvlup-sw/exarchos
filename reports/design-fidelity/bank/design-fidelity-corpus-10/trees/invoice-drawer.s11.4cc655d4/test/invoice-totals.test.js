/** The suite of the totals block of an invoice. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { renderInvoiceTotals } from '../src/billing/invoice-totals.js';
import { getInvoice } from '../src/services/billing.js';

/** The day that each test of this suite reads as today. */
const TODAY = '2026-03-10';

test('each row of the block has its hook, label and amount', () => {
  const html = renderInvoiceTotals(getInvoice('inv_1041'), TODAY);
  const expected = [
    ['subtotal', 'Subtotal', '€824.00'],
    ['tax', 'Tax (19%)', '€156.56'],
    ['total', 'Total', '€980.56'],
    ['paid', 'Paid', '€400.00'],
    ['balance', 'Balance due', '€580.56'],
  ];
  for (const [hook, label, amount] of expected) {
    assert.match(html, new RegExp(`data-total="${hook}"[^>]*><dt>${label.replace(/[()]/g, '\\$&')}</dt><dd[^>]*>${amount}</dd>`), hook);
  }
});

test('only the balance row carries the balance class', () => {
  const html = renderInvoiceTotals(getInvoice('inv_1038'), TODAY);
  assert.equal(html.match(/invoice-detail__balance/g).length, 1);
  assert.match(html, /data-total="balance" class="invoice-detail__balance"/);
});

test('the balance amount is marked only for an overdue invoice', () => {
  const invoice = getInvoice('inv_1041');
  assert.ok(renderInvoiceTotals(invoice, '2099-01-01').includes('<dd class="invoice-detail__due">'));
  assert.ok(!renderInvoiceTotals(invoice, '2000-01-01').includes('invoice-detail__due'));
});
