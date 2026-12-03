/** Q05: when the address names no invoice, the billing page holds no drawer element. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { renderBillingPage } from '../src/billing/page.js';

const TODAY = '2026-03-10';

const DRAWER_MARKERS = [
  'data-kit="drawer"',
  'tk-drawer',
  'data-region="invoice-detail"',
  'data-state="not-found"',
  'role="dialog"',
  'Invoice not found',
];

test('the page with an invoice in the address holds the drawer, so the markers are real', () => {
  const html = renderBillingPage({ today: TODAY, invoice: 'inv_1038' });
  assert.ok(html.includes('data-kit="drawer"'), 'Q05 condition: a named invoice gives a kit drawer');
  assert.ok(html.includes('data-region="invoice-detail"'), 'Q05 condition: a named invoice gives the invoice-detail region');
});

for (const [name, options] of [
  ['no invoice option', { today: TODAY }],
  ['invoice null', { today: TODAY, invoice: null }],
  ['invoice null under the paid filter', { today: TODAY, invoice: null, filter: 'paid' }],
]) {
  test(`no invoice named (${name}): the page holds no drawer element`, () => {
    const html = renderBillingPage(options);
    assert.ok(html.includes('data-region="statement"'), 'Q05 condition: the page itself is rendered');
    for (const marker of DRAWER_MARKERS) {
      assert.ok(!html.includes(marker), `Q05: with no invoice in the address the page holds no drawer element, found ${marker}`);
    }
  });
}
