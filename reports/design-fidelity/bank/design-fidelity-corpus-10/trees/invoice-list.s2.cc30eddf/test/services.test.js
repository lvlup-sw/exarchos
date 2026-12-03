/** The suite of the billing service. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { billingSummary, getInvoice, invoiceStatus, listInvoices } from '../src/services/billing.js';

test('listInvoices gives one summary for each invoice record', () => {
  const invoices = listInvoices();
  assert.equal(invoices.length, 7);
  const marlow = invoices.find((invoice) => invoice.id === 'inv_1042');
  assert.deepEqual(marlow, {
    id: 'inv_1042',
    number: 'INV-1042',
    customer: 'Marlow Finch Ltd',
    issuedOn: '2026-02-18',
    dueOn: '2026-03-20',
    status: 'open',
    currency: 'USD',
    totalMinor: 4800,
    paidMinor: 0,
  });
});

test('getInvoice gives the lines of one invoice, and null for an unknown id', () => {
  assert.equal(getInvoice('inv_1041').lines.length, 2);
  assert.equal(getInvoice('inv_1041').paidMinor, 40000);
  assert.equal(getInvoice('inv_0000'), null);
});

test('billingSummary counts the open invoices and finds the next due date', () => {
  const summary = billingSummary('2026-03-10');
  assert.equal(summary.openCount, 4);
  assert.equal(summary.nextDueOn, '2026-03-20');
  assert.equal(summary.lastPayment.paidOn, '2026-03-05');
});

test('invoiceStatus gives the shown status of an invoice on one day', () => {
  const base = { status: 'open', dueOn: '2026-03-10' };
  assert.equal(invoiceStatus(base, '2026-03-10'), 'open');
  assert.equal(invoiceStatus(base, '2026-03-11'), 'overdue');
  assert.equal(invoiceStatus({ ...base, status: 'paid' }, '2026-04-01'), 'paid');
  assert.equal(invoiceStatus({ ...base, status: 'draft' }, '2026-04-01'), 'draft');
  assert.equal(invoiceStatus({ ...base, status: 'void' }, '2026-04-01'), 'void');
});

test('billingSummary counts the overdue invoices for the day', () => {
  const summary = billingSummary('2026-03-10');
  const expected = listInvoices().filter((invoice) => invoiceStatus(invoice, '2026-03-10') === 'overdue').length;
  assert.equal(summary.overdueCount, expected);
  assert.equal(summary.openCount, 4);
  assert.equal(billingSummary('2099-01-01').overdueCount, 4);
});
