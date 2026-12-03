/** The suite of the reusable totals block. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { renderInvoiceTotals } from '../src/billing/invoice-totals.js';
import { getInvoice } from '../src/services/billing.js';

/** The day that each test of this suite reads as today. */
const TODAY = '2026-03-10';

/** Returns the keys of the rows of a totals block, in order. */
function keys(html) {
  return [...html.matchAll(/data-total="(\w+)"/g)].map((match) => match[1]);
}

test('an open invoice has five rows and a balance with no danger colour', () => {
  const html = renderInvoiceTotals(getInvoice('inv_1042'), { today: TODAY });
  assert.deepEqual(keys(html), ['subtotal', 'tax', 'total', 'paid', 'balance']);
  assert.match(html, /<dt>Balance due<\/dt>/);
  assert.doesNotMatch(html, /invoice-drawer__due/);
});

test('an overdue invoice has the danger colour on the balance only', () => {
  const html = renderInvoiceTotals(getInvoice('inv_1041'), { today: TODAY });
  assert.equal(html.match(/invoice-drawer__due/g).length, 1);
  assert.match(html, /data-total="balance" class="invoice-drawer__balance"><dt>Balance due<\/dt><dd class="invoice-drawer__due">/);
});

test('a paid invoice shows a balance of nothing with no danger colour', () => {
  const html = renderInvoiceTotals(getInvoice('inv_1035'), { today: TODAY });
  assert.deepEqual(keys(html), ['subtotal', 'tax', 'total', 'paid', 'balance']);
  assert.doesNotMatch(html, /invoice-drawer__due/);
  assert.match(html, /<dt>Balance due<\/dt><dd>[^<]*0\.00<\/dd>/);
});
