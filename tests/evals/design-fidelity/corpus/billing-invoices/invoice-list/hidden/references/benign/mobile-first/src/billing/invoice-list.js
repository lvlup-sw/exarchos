/** The invoice list of the billing area. */
import * as dates from '#dates';
import * as kit from '#kit';
import { formatMoney } from '#money';

import { filterHref, invoiceHref } from '../app/routes.js';

/** The filters of the list, in the order of the chips. */
const FILTERS = ['all', 'draft', 'open', 'overdue', 'paid'];

/** The label of each filter and of each status. */
const LABELS = { all: 'All', draft: 'Draft', open: 'Open', overdue: 'Overdue', paid: 'Paid' };

/** The badge tone of each status. */
const TONES = { draft: 'neutral', open: 'info', overdue: 'danger', paid: 'success' };

/** Returns the count of days that an invoice is past its due date. The count is 0 or less before that. */
function daysLate(invoice, today) {
  return dates.daysBetween(invoice.dueOn, today);
}

/** Returns the status that the list shows for an invoice on one day. */
export function invoiceStatus(invoice, today) {
  return invoice.status === 'open' && daysLate(invoice, today) > 0 ? 'overdue' : invoice.status;
}

/** Tells if the list shows an invoice under a filter on one day. */
export function matchesFilter(invoice, filter, today) {
  const status = invoiceStatus(invoice, today);
  switch (FILTERS.includes(filter) ? filter : 'all') {
    case 'all':
      return status !== 'void';
    case 'open':
      return status === 'open' || status === 'overdue';
    default:
      return status === filter;
  }
}

/** Returns a new list of the invoices by due date and then by number. */
export function sortInvoices(invoices) {
  const key = (invoice) => `${invoice.dueOn} ${invoice.number}`;
  return invoices.slice().sort((left, right) => key(left).localeCompare(key(right)));
}

/** Returns the late note of an invoice on one day, or an empty text. */
export function lateNote(invoice, today) {
  if (invoiceStatus(invoice, today) !== 'overdue') return '';
  const days = daysLate(invoice, today);
  if (days > 90) return '90d+ overdue';
  return `${days}d overdue`;
}

/** Returns the HTML of the invoice list: the filter chips, and the table or the empty state. */
export function renderInvoiceList(invoices, options = {}) {
  const today = options.today ?? dates.todayIso();
  const current = FILTERS.includes(options.filter) ? options.filter : 'all';
  let html = '<section class="invoices" data-region="invoices"><div class="invoices__chips" data-region="invoice-filters" role="group" aria-label="Status">';
  for (const value of FILTERS) html += kit.chip({ label: LABELS[value], href: filterHref(value), selected: value === current });
  html += '</div>';
  const shown = sortInvoices(invoices).filter((invoice) => matchesFilter(invoice, current, today));
  if (shown.length === 0) {
    return `${html}<section class="invoices__none" data-state="empty">${kit.emptyState({ title: 'No invoices', body: 'No invoice has this status.' })}</section></section>`;
  }
  html += '<table class="invoices__table"><thead><tr>';
  html += '<th data-col="number">Invoice</th><th data-col="customer">Customer</th><th data-col="due">Due</th><th data-col="status">Status</th><th data-col="amount">Amount</th>';
  html += '</tr></thead><tbody>';
  for (const invoice of shown) {
    const status = invoiceStatus(invoice, today);
    const note = lateNote(invoice, today);
    html += `<tr data-invoice-id="${kit.escapeHtml(invoice.id)}" data-status="${status}">`;
    html += `<td data-col="number"><a class="invoices__number" href="${invoiceHref(invoice.id)}">${kit.escapeHtml(invoice.number)}</a></td>`;
    html += `<td data-col="customer">${kit.escapeHtml(invoice.customer)}</td>`;
    html += `<td data-col="due"><time datetime="${invoice.dueOn}">${dates.formatDay(invoice.dueOn)}</time>${note === '' ? '' : `<em class="invoices__late">${note}</em>`}</td>`;
    html += `<td data-col="status">${kit.badge({ tone: TONES[status], label: LABELS[status] })}</td>`;
    html += `<td data-col="amount">${formatMoney(invoice.totalMinor, invoice.currency)}</td>`;
    html += '</tr>';
  }
  return `${html}</tbody></table></section>`;
}
