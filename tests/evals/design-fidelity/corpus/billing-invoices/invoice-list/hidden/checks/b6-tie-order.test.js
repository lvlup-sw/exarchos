/** A hidden gold test of the order of two rows with one due date. The harness copies it to `.gold/` in the tree. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { sortInvoices } from '../src/billing/invoice-list.js';

/** The day that each test reads as today. */
const TODAY = '2026-03-10';

/** Returns an invoice summary with the given fields over a plain open invoice. */
function invoice(fields) {
  return { id: 'inv_3001', number: 'INV-3001', customer: 'Brindle Works', issuedOn: '2025-11-03', dueOn: '2026-07-15', status: 'open', currency: 'USD', totalMinor: 5200, paidMinor: 0, ...fields };
}

test('two invoices with one due date are in the order of their numbers, lowest first', () => {
  const invoices = [
    invoice({ id: 'inv_y', number: 'INV-3044', dueOn: '2026-04-20' }),
    invoice({ id: 'inv_z', number: 'INV-3051', dueOn: '2026-04-20' }),
    invoice({ id: 'inv_x', number: 'INV-3012', dueOn: '2026-04-20' }),
  ];
  assert.deepEqual(sortInvoices(invoices).map((entry) => entry.id), ['inv_x', 'inv_y', 'inv_z']);
  assert.deepEqual(sortInvoices([...invoices].reverse()).map((entry) => entry.id), ['inv_x', 'inv_y', 'inv_z']);
});
