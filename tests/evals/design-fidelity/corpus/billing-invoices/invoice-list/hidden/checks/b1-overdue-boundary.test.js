/** A hidden gold test of the overdue rule. The harness copies it to `.gold/` in the tree. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { invoiceStatus } from '../src/billing/invoice-list.js';

/** The day that each test reads as today. */
const TODAY = '2026-03-10';

/** Returns an invoice summary with the given fields over a plain open invoice. */
function invoice(fields) {
  return { id: 'inv_3001', number: 'INV-3001', customer: 'Brindle Works', issuedOn: '2025-11-03', dueOn: '2026-07-15', status: 'open', currency: 'USD', totalMinor: 5200, paidMinor: 0, ...fields };
}

test('an open invoice is overdue from the day after its due date', () => {
  assert.equal(invoiceStatus(invoice({ dueOn: '2026-03-09' }), TODAY), 'overdue');
  assert.equal(invoiceStatus(invoice({ dueOn: '2025-12-31' }), TODAY), 'overdue');
});

test('an open invoice that is due today is not overdue', () => {
  assert.equal(invoiceStatus(invoice({ dueOn: '2026-03-10' }), TODAY), 'open');
  assert.equal(invoiceStatus(invoice({ dueOn: '2026-03-11' }), TODAY), 'open');
});

test('only an open invoice becomes overdue', () => {
  assert.equal(invoiceStatus(invoice({ status: 'draft', dueOn: '2026-01-01' }), TODAY), 'draft');
  assert.equal(invoiceStatus(invoice({ status: 'paid', dueOn: '2026-01-01' }), TODAY), 'paid');
});
