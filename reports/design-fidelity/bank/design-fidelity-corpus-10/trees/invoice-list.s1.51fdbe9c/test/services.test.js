/** The suite of the billing service. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { billingSummary, getInvoice, listInvoices, listInvoicesOn, standingOn } from '../src/services/billing.js';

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

test('standingOn gives overdue only from the day after the due day', () => {
  const open = { status: 'open', dueOn: '2026-03-10' };
  assert.deepEqual(standingOn(open, '2026-03-10'), { displayStatus: 'open', daysPastDue: 0 });
  assert.deepEqual(standingOn(open, '2026-03-11'), { displayStatus: 'overdue', daysPastDue: 1 });
  assert.deepEqual(standingOn(open, '2026-03-09'), { displayStatus: 'open', daysPastDue: 0 });
  assert.deepEqual(standingOn({ status: 'paid', dueOn: '2026-01-01' }, '2026-03-10'), { displayStatus: 'paid', daysPastDue: 0 });
  assert.deepEqual(standingOn({ status: 'void', dueOn: '2026-01-01' }, '2026-03-10'), { displayStatus: 'void', daysPastDue: 0 });
});

test('listInvoicesOn adds the status and the days past due to each summary', () => {
  const invoices = listInvoicesOn('2026-03-10');
  assert.equal(invoices.length, listInvoices().length);
  const marlow = invoices.find((invoice) => invoice.id === 'inv_1042');
  assert.equal(marlow.number, 'INV-1042');
  assert.equal(marlow.displayStatus, 'open');
  assert.equal(marlow.daysPastDue, 0);
  assert.equal(listInvoicesOn('2026-04-20').find((invoice) => invoice.id === 'inv_1042').daysPastDue, 31);
});
