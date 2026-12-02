/** A hidden gold test of the late note. The harness copies it to `.gold/` in the tree. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { lateNote } from '../src/billing/invoice-list.js';

/** The day that each test reads as today. */
const TODAY = '2026-03-10';

/** Returns an invoice summary with the given fields over a plain open invoice. */
function invoice(fields) {
  return { id: 'inv_3001', number: 'INV-3001', customer: 'Brindle Works', issuedOn: '2025-11-03', dueOn: '2026-07-15', status: 'open', currency: 'USD', totalMinor: 5200, paidMinor: 0, ...fields };
}

test('the late note counts the days after the due date', () => {
  assert.equal(lateNote(invoice({ dueOn: '2026-03-03' }), TODAY), '7d overdue');
  assert.equal(lateNote(invoice({ dueOn: '2026-01-09' }), TODAY), '60d overdue');
});

test('the late note counts 90 days and reads 90d+ above 90 days', () => {
  assert.equal(lateNote(invoice({ dueOn: '2025-12-10' }), TODAY), '90d overdue');
  assert.equal(lateNote(invoice({ dueOn: '2025-12-09' }), TODAY), '90d+ overdue');
  assert.equal(lateNote(invoice({ dueOn: '2025-06-01' }), TODAY), '90d+ overdue');
});

test('an invoice that is not overdue has no late note', () => {
  assert.equal(lateNote(invoice({ dueOn: '2026-07-15' }), TODAY), '');
  assert.equal(lateNote(invoice({ status: 'paid', dueOn: '2026-01-09' }), TODAY), '');
});
