/** The text of the payment reminder that the console mails for an overdue invoice. */
import { formatMoney } from '#money';

import { invoiceHref } from '../app/routes.js';
import { getInvoice } from '../services/billing.js';

import { lateNote } from './invoice-list.js';

/** The address of the console, which each link of a mail starts with. */
const CONSOLE_ORIGIN = 'https://console.tallybook.example';

/** Returns the text of the reminder for one invoice on one day, or null for an invoice that is not overdue. */
export function reminderText(invoiceId, today) {
  const invoice = getInvoice(invoiceId);
  const note = invoice === null ? '' : lateNote(invoice, today);
  if (note === '') return null;
  const amount = formatMoney(invoice.totalMinor - invoice.paidMinor, invoice.currency);
  return `Invoice ${invoice.number} is ${note}. ${amount} is open. Pay at ${CONSOLE_ORIGIN}${invoiceHref(invoice.id)}`;
}
