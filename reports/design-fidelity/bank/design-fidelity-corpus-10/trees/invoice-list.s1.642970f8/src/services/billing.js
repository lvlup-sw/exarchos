/** The billing service. Each view of the billing area gets its invoices and its figures from this module. */
import { sumMinor } from '#money';

import { daysBetween } from '#dates';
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

/** Returns an invoice summary with the status its row shows and its days past due on one day. */
export function assessInvoice(invoice, today) {
  const daysPastDue = invoice.status === 'open' ? Math.max(0, daysBetween(invoice.dueOn, today)) : 0;
  return { ...invoice, shownStatus: daysPastDue > 0 ? 'overdue' : invoice.status, daysPastDue };
}

/** Returns each invoice summary with its shown status and its days past due on one day. */
export function listInvoiceStatuses(today) {
  return listInvoices().map((invoice) => assessInvoice(invoice, today));
}

/** Returns the figures of the summary panel for one day. */
export function billingSummary(today) {
  const invoices = listInvoices();
  const open = invoices.filter((invoice) => invoice.status === 'open');
  const upcoming = open.map((invoice) => invoice.dueOn).filter((dueOn) => dueOn >= today).sort();
  const payments = readInvoices()
    .flatMap((record) => record.payments.map((payment) => ({ ...payment, currency: record.currency })))
    .sort((left, right) => right.paidOn.localeCompare(left.paidOn));
  return { openCount: open.length, nextDueOn: upcoming[0] ?? null, lastPayment: payments[0] ?? null };
}
