/** The invoice list of the billing area: the status filter chips, and the table of invoices or the empty state. */
import { daysBetween, formatDay, todayIso } from '#dates';
import { badge, chip, emptyState, escapeHtml } from '#kit';
import { formatMoney } from '#money';

import { filterHref, invoiceHref } from '../app/routes.js';
import { classNames } from '../lib/html.js';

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

/** The columns of the table, from left to right. */
const COLUMNS = [
  { id: 'number', label: 'Invoice' },
  { id: 'customer', label: 'Customer' },
  { id: 'due', label: 'Due' },
  { id: 'status', label: 'Status' },
  { id: 'amount', label: 'Amount' },
];

/** The count of late days above which the late note does not give the exact count. */
const LATE_CAP_DAYS = 90;

/** Returns a known filter. A missing or unknown filter gives `all`. */
export function normalizeFilter(filter) {
  return FILTERS.some((entry) => entry.id === filter) ? filter : 'all';
}

/** Returns the count of days that an invoice is late on one day. The count is 0 or less when it is not late. */
function daysLate(invoice, today) {
  return daysBetween(invoice.dueOn, today);
}

/** Returns the status that the list shows for an invoice on one day. Only an open invoice past its due day is overdue. */
export function invoiceStatus(invoice, today) {
  if (invoice.status === 'open' && daysLate(invoice, today) > 0) return 'overdue';
  return invoice.status;
}

/** Tells if the list shows an invoice under a filter on one day. An unknown filter shows each invoice. */
export function matchesFilter(invoice, filter, today) {
  const known = normalizeFilter(filter);
  return known === 'all' || invoiceStatus(invoice, today) === known;
}

/** Returns a new list of the invoices in the order of their due days, earliest first. Equal days keep the order of the numbers. */
export function sortInvoices(invoices) {
  return [...invoices].sort((left, right) => left.dueOn.localeCompare(right.dueOn) || left.number.localeCompare(right.number));
}

/** Returns the late note of an invoice on one day, or an empty text when the invoice is not overdue. */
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

/** Returns the header row of the table. */
function renderHead() {
  const cells = COLUMNS.map((column) => `<th scope="col" class="invoice-list__cell--${column.id}" data-col="${column.id}">${column.label}</th>`);
  return `<thead><tr>${cells.join('')}</tr></thead>`;
}

/** Returns one row of the table for an invoice on one day. */
function renderRow(invoice, today) {
  const status = invoiceStatus(invoice, today);
  const note = lateNote(invoice, today);
  const { label, tone } = STATUS_BADGES[status] ?? { label: status, tone: 'neutral' };
  const id = escapeHtml(invoice.id);
  const late = note === '' ? '' : `<span class="invoice-list__late">${escapeHtml(note)}</span>`;
  return [
    `<tr class="${classNames('invoice-list__row', status === 'overdue' && 'invoice-list__row--overdue')}" data-invoice-id="${id}" data-status="${escapeHtml(status)}">`,
    `<td class="invoice-list__cell--number" data-col="number"><a href="${escapeHtml(invoiceHref(invoice.id))}">${escapeHtml(invoice.number)}</a></td>`,
    `<td class="invoice-list__cell--customer" data-col="customer">${escapeHtml(invoice.customer)}</td>`,
    `<td class="invoice-list__cell--due" data-col="due">${escapeHtml(formatDay(invoice.dueOn))}${late}</td>`,
    `<td class="invoice-list__cell--status" data-col="status">${badge({ tone, label })}</td>`,
    `<td class="invoice-list__cell--amount" data-col="amount">${escapeHtml(formatMoney(invoice.totalMinor, invoice.currency))}</td>`,
    '</tr>',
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
  const { today = todayIso() } = options;
  const shown = sortInvoices(invoices.filter((invoice) => matchesFilter(invoice, filter, today)));
  const body =
    shown.length === 0
      ? renderEmpty()
      : `<table class="invoice-list__table">${renderHead()}<tbody>${shown.map((invoice) => renderRow(invoice, today)).join('')}</tbody></table>`;
  return `<div id="statement-table" class="invoice-list" data-region="invoices">${renderFilters(filter)}${body}</div>`;
}
