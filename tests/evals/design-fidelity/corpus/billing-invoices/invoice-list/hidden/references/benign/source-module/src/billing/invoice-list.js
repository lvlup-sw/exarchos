/** The invoice list of the billing area. */
import { daysBetween, formatDay, todayIso } from '#dates';
import { badge, chip, emptyState, escapeHtml } from '#kit';
import { formatMoney } from '#money';

import { filterHref, invoiceHref } from '../app/routes.js';

/** Each filter with its label and with the statuses that it shows. */
const FILTERS = new Map([
  ['all', { label: 'All', statuses: ['draft', 'open', 'overdue', 'paid'] }],
  ['draft', { label: 'Draft', statuses: ['draft'] }],
  ['open', { label: 'Open', statuses: ['open', 'overdue'] }],
  ['overdue', { label: 'Overdue', statuses: ['overdue'] }],
  ['paid', { label: 'Paid', statuses: ['paid'] }],
]);

/** The badge of each status that the list shows. */
const BADGES = new Map([
  ['draft', { tone: 'neutral', label: 'Draft' }],
  ['open', { tone: 'info', label: 'Open' }],
  ['overdue', { tone: 'danger', label: 'Overdue' }],
  ['paid', { tone: 'success', label: 'Paid' }],
]);

/** Returns the digits of an invoice number as a number. */
function serial(invoice) {
  return Number(invoice.number.replace(/\D/g, ''));
}

/** Returns the status that the list shows for an invoice on one day. */
export function invoiceStatus(invoice, today) {
  const late = invoice.status === 'open' && today > invoice.dueOn;
  return late ? 'overdue' : invoice.status;
}

/** Tells if the list shows an invoice under a filter on one day. */
export function matchesFilter(invoice, filter, today) {
  const { statuses } = FILTERS.get(filter) ?? FILTERS.get('all');
  return statuses.includes(invoiceStatus(invoice, today));
}

/** Returns a new list of the invoices by due date, and by the digits of the number for one due date. */
export function sortInvoices(invoices) {
  return Array.from(invoices).sort((left, right) => daysBetween(right.dueOn, left.dueOn) || serial(left) - serial(right));
}

/** Returns the late note of an invoice on one day, or an empty text. */
export function lateNote(invoice, today) {
  const days = invoiceStatus(invoice, today) === 'overdue' ? daysBetween(invoice.dueOn, today) : 0;
  if (days <= 0) return '';
  return days <= 90 ? `${days}d overdue` : '90d+ overdue';
}

/** Returns one row of the table. */
function row(invoice, today) {
  const status = invoiceStatus(invoice, today);
  const note = lateNote(invoice, today);
  return [
    `<tr class="billing-invoice" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${status}">`,
    `<td class="billing-invoice__number" data-col="number"><a href="${invoiceHref(invoice.id)}">${escapeHtml(invoice.number)}</a></td>`,
    `<td data-col="customer">${escapeHtml(invoice.customer)}</td>`,
    `<td class="billing-invoice__due" data-col="due">${formatDay(invoice.dueOn)}${note && `<br><span class="billing-invoice__late">${note}</span>`}</td>`,
    `<td data-col="status">${badge(BADGES.get(status))}</td>`,
    `<td class="billing-invoice__amount" data-col="amount">${formatMoney(invoice.totalMinor, invoice.currency)}</td>`,
    '</tr>',
  ].join('');
}

/** Returns the HTML of the invoice list: the filter chips, and the table or the empty state. */
export function renderInvoiceList(invoices, options = {}) {
  const today = options.today ?? todayIso();
  const current = FILTERS.has(options.filter) ? options.filter : 'all';
  const chips = [...FILTERS].map(([value, { label }]) => chip({ label, href: filterHref(value), selected: value === current }));
  const shown = sortInvoices(invoices).filter((invoice) => matchesFilter(invoice, current, today));
  const head =
    '<thead><tr><th scope="col" data-col="number">Invoice</th><th scope="col" data-col="customer">Customer</th><th scope="col" data-col="due">Due</th>' +
    '<th scope="col" data-col="status">Status</th><th class="billing-invoice__amount" scope="col" data-col="amount">Amount</th></tr></thead>';
  const table = `<table class="billing-invoices__table">${head}<tbody>${shown.map((invoice) => row(invoice, today)).join('')}</tbody></table>`;
  const none = `<div class="billing-invoices__none" data-state="empty">${emptyState({ title: 'No invoices', body: 'No invoice has this status.' })}</div>`;
  return `<div class="billing-invoices" data-region="invoices"><div class="billing-invoices__filters" data-region="invoice-filters">${chips.join('')}</div>${shown.length > 0 ? table : none}</div>`;
}
