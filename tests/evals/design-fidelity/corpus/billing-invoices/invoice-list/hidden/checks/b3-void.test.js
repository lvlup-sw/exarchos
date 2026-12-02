/** A hidden gold test of the void rule. The harness copies it to `.gold/` in the tree. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { matchesFilter } from '../src/billing/invoice-list.js';
import { renderBillingPage } from '../src/billing/page.js';

/** The day that each test reads as today. */
const TODAY = '2026-03-10';

/** Returns an invoice summary with the given fields over a plain open invoice. */
function invoice(fields) {
  return { id: 'inv_3001', number: 'INV-3001', customer: 'Brindle Works', issuedOn: '2025-11-03', dueOn: '2026-07-15', status: 'open', currency: 'USD', totalMinor: 5200, paidMinor: 0, ...fields };
}

test('no filter shows a void invoice', () => {
  for (const filter of ['all', 'draft', 'open', 'overdue', 'paid']) {
    assert.equal(matchesFilter(invoice({ status: 'void', dueOn: '2026-01-15' }), filter, TODAY), false, filter);
  }
});

test('the billing page shows no void invoice of the account', () => {
  const html = renderBillingPage({ today: TODAY });
  assert.ok(html.includes('INV-1035'));
  assert.ok(!html.includes('INV-1030'));
});
