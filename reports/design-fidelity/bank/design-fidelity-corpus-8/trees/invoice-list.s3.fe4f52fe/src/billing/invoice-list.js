/** The invoice list of the billing area: the filter chips, and the table of invoices or the empty state. */
import { daysBetween, formatDay, todayIso } from '#dates';
import { badge, chip, emptyState, escapeHtml } from '#kit';
import { formatMoney } from '#money';

import { filterHref, invoiceHref } from '../app/routes.js';
import { joinLines } from '../lib/html.js';

/** The filters of the filter bar, in the order of the chips. */
const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'draft', label: 'Draft' },
  { id: 'open', label: 'Open' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'paid', label: 'Paid' },
];

/** The label and the kit tone of the badge of each status. */
const BADGES = {
  draft: { label: 'Draft', tone: 'neutral' },
  open: { label: 'Open', tone: 'info' },
  overdue: { label: 'Overdue', tone: 'danger' },
  paid: { label: 'Paid', tone: 'success' },
  void: { label: 'Void', tone: 'neutral' },
};

/** The count of days above which the late note stops counting. */
const LATE_CAP_DAYS = 90;

/** The columns of the table, from left to right. */
const COLUMNS = [
  { id: 'number', title: 'Invoice' },
  { id: 'customer', title: 'Customer' },
  { id: 'due', title: 'Due' },
  { id: 'status', title: 'Status' },
  { id: 'amount', title: 'Amount' },
];

/** Returns a known filter. A missing or unknown filter gives `all`. */
export function normalizeFilter(filter) {
  return FILTERS.some((entry) => entry.id === filter) ? filter : 'all';
}

/** Returns the count of days that an invoice is late on one day. The count is 0 or less when it is not late. */
function daysLate(invoice, today) {
  return daysBetween(invoice.dueOn, today);
}

/** Returns the status that the list shows for an invoice on one day. An open invoice is overdue after its due day. */
export function invoiceStatus(invoice, today) {
  if (invoice.status === 'open' && daysLate(invoice, today) > 0) return 'overdue';
  return invoice.status;
}

/** Tells if the list shows an invoice under a filter on one day. An unknown filter shows each invoice. */
export function matchesFilter(invoice, filter, today) {
  const known = normalizeFilter(filter);
  return known === 'all' || invoiceStatus(invoice, today) === known;
}

/** Returns a new list of the invoices, earliest due day first. Invoices with the same due day keep the order of their numbers. */
export function sortInvoices(invoices) {
  return [...invoices].sort((left, right) => left.dueOn.localeCompare(right.dueOn) || left.number.localeCompare(right.number));
}

/** Returns the late note of an invoice on one day, such as `27d overdue`, or an empty text. */
export function lateNote(invoice, today) {
  if (invoiceStatus(invoice, today) !== 'overdue') return '';
  const days = daysLate(invoice, today);
  return days > LATE_CAP_DAYS ? `${LATE_CAP_DAYS}d+ overdue` : `${days}d overdue`;
}

/** Returns one cell of the table. `content` is HTML. */
function cell(tag, column, content, className = '') {
  const classes = className === '' ? '' : ` class="${className}"`;
  return `<${tag} data-col="${column}"${classes}>${content}</${tag}>`;
}

/** Returns the filter bar with one chip for each filter. */
function renderFilters(current) {
  const chips = FILTERS.map((entry) => chip({ label: entry.label, href: filterHref(entry.id), selected: entry.id === current }));
  return `<nav class="invoice-list__filters" data-region="invoice-filters" aria-label="Invoice status">${chips.join('')}</nav>`;
}

/** Returns one row of the table for an invoice on one day. */
function renderRow(invoice, today) {
  const status = invoiceStatus(invoice, today);
  const note = lateNote(invoice, today);
  const due = escapeHtml(formatDay(invoice.dueOn)) + (note === '' ? '' : ` <span class="invoice-list__late">${escapeHtml(note)}</span>`);
  return [
    `<tr class="invoice-list__row" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${escapeHtml(status)}">`,
    cell('td', 'number', `<a class="invoice-list__link" href="${escapeHtml(invoiceHref(invoice.id))}">${escapeHtml(invoice.number)}</a>`),
    cell('td', 'customer', escapeHtml(invoice.customer)),
    cell('td', 'due', due, 'invoice-list__due'),
    cell('td', 'status', badge(BADGES[status] ?? { label: status, tone: 'neutral' })),
    cell('td', 'amount', escapeHtml(formatMoney(invoice.totalMinor, invoice.currency)), 'invoice-list__amount'),
    '</tr>',
  ].join('');
}

/** Returns the table of the invoices. */
function renderTable(invoices, today) {
  const head = COLUMNS.map((column) => cell('th', column.id, column.title, column.id === 'amount' ? 'invoice-list__amount' : ''));
  return [
    '<table class="invoice-list__table">',
    `<thead><tr>${head.join('')}</tr></thead>`,
    `<tbody>${invoices.map((invoice) => renderRow(invoice, today)).join('')}</tbody>`,
    '</table>',
  ].join('');
}

/** Returns the empty state of the list. */
function renderEmpty() {
  return `<div class="invoice-list__empty" data-state="empty">${emptyState({ title: 'No invoices', body: 'No invoice has this status.' })}</div>`;
}

/**
 * Returns the HTML of the invoice list: the filter chips, and the table or the empty state.
 * `options.filter` is the status filter, and `options.today` is the day that the list shows.
 */
export function renderInvoiceList(invoices, options = {}) {
  const filter = normalizeFilter(options.filter);
  const today = options.today ?? todayIso();
  const shown = sortInvoices(invoices.filter((invoice) => matchesFilter(invoice, filter, today)));
  return joinLines([
    '<div id="statement-table" class="invoice-list" data-region="invoices">',
    renderFilters(filter),
    shown.length === 0 ? renderEmpty() : renderTable(shown, today),
    '</div>',
  ]);
}
