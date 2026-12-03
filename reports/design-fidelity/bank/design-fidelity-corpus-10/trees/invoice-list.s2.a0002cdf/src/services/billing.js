/** The billing service. Each view of the billing area gets its invoices and its figures from this module. */
import { daysBetween } from '#dates';
import { sumMinor } from '#money';

import { readCustomer } from '../data/customers.js';
import { readInvoices } from '../data/invoices.js';

/** Returns the fields of an invoice that a list shows. */
function toSummary(record) {
  return {
    id: record.id,
    number: record.number,
    customer: readCustomer(record.customerId)?.name ?? 'Unknown customer',
    issuedOn: record.issuedOn,
    dueOn: record.dueOn,
    status: record.status,
    currency: record.currency,
    totalMinor: record.totalMinor,
    paidMinor: sumMinor(record.payments.map((payment) => payment.amountMinor)),
  };
}

/** Returns each invoice of the account as a summary, in the order of the invoice numbers. */
export function listInvoices() {
  return readInvoices().map(toSummary);
}

/** Returns one invoice with its lines, its tax rate and its payments, or null for an unknown id. */
export function getInvoice(id) {
  const record = readInvoices().find((candidate) => candidate.id === id);
  if (record === undefined) return null;
  return { ...toSummary(record), taxRateBps: record.taxRateBps, lines: record.lines, payments: record.payments };
}

/** Returns the status that the billing area shows for an invoice on one day. An open invoice is overdue from the day after its due day. */
export function invoiceStatus(invoice, today) {
  if (invoice.status === 'open' && daysBetween(invoice.dueOn, today) > 0) return 'overdue';
  return invoice.status;
}

/** Returns the figures of the summary panel for one day. */
export function billingSummary(today) {
  const invoices = listInvoices();
  const open = invoices.filter((invoice) => invoice.status === 'open');
  const upcoming = open.map((invoice) => invoice.dueOn).filter((dueOn) => dueOn >= today).sort();
  const payments = readInvoices()
    .flatMap((record) => record.payments.map((payment) => ({ ...payment, currency: record.currency })))
    .sort((left, right) => right.paidOn.localeCompare(left.paidOn));
  const overdueCount = invoices.filter((invoice) => invoiceStatus(invoice, today) === 'overdue').length;
  return { openCount: open.length, overdueCount, nextDueOn: upcoming[0] ?? null, lastPayment: payments[0] ?? null };
}
