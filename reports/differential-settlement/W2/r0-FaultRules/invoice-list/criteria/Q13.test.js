/** Q13: an open invoice whose due date is today has the status `open`. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { invoiceStatus } from '../src/billing/invoice-list.js';

test('Q13: invoiceStatus gives open for an open invoice due today', () => {
  const today = '2026-03-10';
  const invoice = {
    id: 'inv_2001',
    number: 'INV-2001',
    customer: 'Tern Outfitters',
    issuedOn: '2026-02-08',
    dueOn: today,
    status: 'open',
    currency: 'USD',
    totalMinor: 7300,
    paidMinor: 0,
  };
  assert.equal(invoice.dueOn, today, 'condition: the due date is today');
  assert.equal(invoice.status, 'open', 'condition: the stored status is open');
  assert.equal(invoiceStatus(invoice, today), 'open', 'Q13: due today is open, not overdue');

  const yesterday = { ...invoice, dueOn: '2026-03-09' };
  assert.equal(invoiceStatus(yesterday, today), 'overdue', 'control: due yesterday is overdue');
});
