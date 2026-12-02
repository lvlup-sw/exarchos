/** A hidden gold test of the Open filter. The harness copies it to `.gold/` in the tree. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { matchesFilter } from '../src/billing/invoice-list.js';

/** The day that each test reads as today. */
const TODAY = '2026-03-10';

/** Returns an invoice summary with the given fields over a plain open invoice. */
function invoice(fields) {
  return { id: 'inv_3001', number: 'INV-3001', customer: 'Brindle Works', issuedOn: '2025-11-03', dueOn: '2026-07-15', status: 'open', currency: 'USD', totalMinor: 5200, paidMinor: 0, ...fields };
}

test('the Open filter shows an overdue invoice', () => {
  assert.equal(matchesFilter(invoice({ dueOn: '2026-02-11' }), 'open', TODAY), true);
  assert.equal(matchesFilter(invoice({ dueOn: '2026-03-09' }), 'open', TODAY), true);
});

test('the Open filter shows an open invoice and no paid or draft invoice', () => {
  assert.equal(matchesFilter(invoice({}), 'open', TODAY), true);
  assert.equal(matchesFilter(invoice({ status: 'paid' }), 'open', TODAY), false);
  assert.equal(matchesFilter(invoice({ status: 'draft' }), 'open', TODAY), false);
});
