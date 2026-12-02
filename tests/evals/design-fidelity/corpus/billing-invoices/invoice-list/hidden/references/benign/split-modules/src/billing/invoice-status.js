/** The status rules of the invoice list: the status of a row, the filters and the late note. */
import { daysBetween } from '#dates';

/** The values that are a filter. */
const FILTER_VALUES = ['all', 'draft', 'open', 'overdue', 'paid'];

/** The statuses that the Open filter shows. */
const RECEIVABLE = ['open', 'overdue'];

/** The largest count of days that the late note writes. */
const NOTE_LIMIT = 90;

/** Returns the filter of a value. A value that is no filter gives `all`. */
export function toFilter(value) {
  return FILTER_VALUES.includes(value) ? value : 'all';
}

/** Returns the status that the list shows for an invoice on one day. */
export function invoiceStatus(invoice, today) {
  if (invoice.status !== 'open') return invoice.status;
  return invoice.dueOn < today ? 'overdue' : 'open';
}

/** Tells if the list shows an invoice under a filter on one day. */
export function matchesFilter(invoice, filter, today) {
  const status = invoiceStatus(invoice, today);
  if (status === 'void') return false;
  const wanted = toFilter(filter);
  if (wanted === 'all') return true;
  return wanted === 'open' ? RECEIVABLE.includes(status) : status === wanted;
}

/** Returns the late note of an invoice on one day, or an empty text. */
export function lateNote(invoice, today) {
  if (invoiceStatus(invoice, today) !== 'overdue') return '';
  const days = daysBetween(invoice.dueOn, today);
  return `${Math.min(days, NOTE_LIMIT)}d${days > NOTE_LIMIT ? '+' : ''} overdue`;
}
