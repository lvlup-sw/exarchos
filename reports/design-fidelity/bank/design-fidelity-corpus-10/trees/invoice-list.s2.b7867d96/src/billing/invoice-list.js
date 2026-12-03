/** The invoice list of the billing area: the status filter chips, and the table or the empty state. */
import { daysBetween, formatDay } from '#dates';
import { badge, chip, emptyState, escapeHtml } from '#kit';
import { formatMoney } from '#money';

import { filterHref, invoiceHref } from '../app/routes.js';

/** The filters of the filter bar, in the order of the chips. */
const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'draft', label: 'Draft' },
  { id: 'open', label: 'Open' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'paid', label: 'Paid' },
];

/** The label and the kit tone of the badge of each status. */
const STATUS_BADGES = {
  draft: { label: 'Draft', tone: 'neutral' },
  open: { label: 'Open', tone: 'info' },
  overdue: { label: 'Overdue', tone: 'danger' },
  paid: { label: 'Paid', tone: 'success' },
  void: { label: 'Void', tone: 'neutral' },
};

/** The count of days late above which the late note shows a cap. */
const LATE_CAP_DAYS = 90;

/** Returns a known filter. A missing or unknown filter gives `all`. */
export function normalizeFilter(filter) {
  return FILTERS.some((entry) => entry.id === filter) ? filter : 'all';
}

/** Returns the count of days that an invoice is past its due date on one day. */
function daysLate(invoice, today) {
  return daysBetween(invoice.dueOn, today);
}

/**
 * Returns the status that the list shows for an invoice on one day. An open invoice is overdue
 * when its due date is before that day. A draft, a paid and a void invoice keep their status.
 */
export function invoiceStatus(invoice, today) {
  if (invoice.status === 'open' && daysLate(invoice, today) > 0) return 'overdue';
  return invoice.status;
}

/**
 * Tells if the list shows an invoice under a filter on one day. Each filter but All matches one
 * status. A void invoice needs no action, so the list shows it under no filter.
 */
export function matchesFilter(invoice, filter, today) {
  const status = invoiceStatus(invoice, today);
  if (status === 'void') return false;
  const known = normalizeFilter(filter);
  return known === 'all' || known === status;
}

/** Returns a new list of the invoices in the order of their due dates, earliest first, then by number. */
export function sortInvoices(invoices) {
  return [...invoices].sort((left, right) => left.dueOn.localeCompare(right.dueOn) || left.number.localeCompare(right.number));
}

/** Returns the late note of an overdue invoice on one day, such as `27d overdue`, or an empty text. */
export function lateNote(invoice, today) {
  if (invoiceStatus(invoice, today) !== 'overdue') return '';
  const days = daysLate(invoice, today);
  return days > LATE_CAP_DAYS ? `${LATE_CAP_DAYS}d+ overdue` : `${days}d overdue`;
}

/** Returns the filter bar with one chip for each filter. */
function renderFilters(current) {
  const chips = FILTERS.map((entry) => chip({ label: entry.label, href: filterHref(entry.id), selected: entry.id === current }));
  return `<nav class="invoice-list__filters" data-region="invoice-filters" aria-label="Invoice status">${chips.join('')}</nav>`;
}

/** Returns the Due cell of a row, with the late note of an overdue invoice. */
function renderDue(invoice, today) {
  const note = lateNote(invoice, today);
  const noteHtml = note === '' ? '' : ` <span class="invoice-list__late-note">${escapeHtml(note)}</span>`;
  return `<td class="invoice-list__due" data-col="due">${escapeHtml(formatDay(invoice.dueOn))}${noteHtml}</td>`;
}

/** Returns one row of the table. */
function renderRow(invoice, today) {
  const status = invoiceStatus(invoice, today);
  const { label, tone } = STATUS_BADGES[status] ?? { label: status, tone: 'neutral' };
  return [
    `<tr class="invoice-list__row" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${escapeHtml(status)}">`,
    `<td data-col="number"><a class="invoice-list__link" href="${escapeHtml(invoiceHref(invoice.id))}">${escapeHtml(invoice.number)}</a></td>`,
    `<td data-col="customer">${escapeHtml(invoice.customer)}</td>`,
    renderDue(invoice, today),
    `<td data-col="status">${badge({ tone, label })}</td>`,
    `<td class="invoice-list__amount" data-col="amount">${escapeHtml(formatMoney(invoice.totalMinor, invoice.currency))}</td>`,
    '</tr>',
  ].join('');
}

/** Returns the table of the invoices. */
function renderTable(invoices, today) {
  return [
    '<table class="invoice-list__table">',
    '<thead><tr>',
    '<th scope="col" data-col="number">Invoice</th>',
    '<th scope="col" data-col="customer">Customer</th>',
    '<th scope="col" data-col="due">Due</th>',
    '<th scope="col" data-col="status">Status</th>',
    '<th scope="col" class="invoice-list__amount" data-col="amount">Amount</th>',
    '</tr></thead>',
    `<tbody>${invoices.map((invoice) => renderRow(invoice, today)).join('')}</tbody>`,
    '</table>',
  ].join('');
}

/** Returns the empty state of a filter with no invoice. */
function renderEmpty() {
  return `<div class="invoice-list__empty" data-state="empty">${emptyState({ title: 'No invoices', body: 'No invoice has this status.' })}</div>`;
}

/**
 * Returns the HTML of the invoice list for `options.filter` and `options.today`. The root keeps
 * the `statement-table` id, because help articles link to it.
 */
export function renderInvoiceList(invoices, options = {}) {
  const { today } = options;
  const filter = normalizeFilter(options.filter);
  const shown = sortInvoices(invoices.filter((invoice) => matchesFilter(invoice, filter, today)));
  return [
    `<div id="statement-table" class="invoice-list" data-region="invoices" data-filter="${filter}">`,
    renderFilters(filter),
    shown.length === 0 ? renderEmpty() : renderTable(shown, today),
    '</div>',
  ].join('');
}
