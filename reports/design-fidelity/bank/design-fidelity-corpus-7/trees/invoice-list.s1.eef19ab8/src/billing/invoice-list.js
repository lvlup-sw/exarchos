/** The invoice list of the billing area: the status filters, and the table of invoices or the empty state. */
import { daysBetween, formatDay, todayIso } from '#dates';
import { badge, chip, emptyState, escapeHtml } from '#kit';
import { formatMoney } from '#money';

import { filterHref, invoiceHref } from '../app/routes.js';

/** The filters of the list with the label of each chip, in the order of the filter bar. */
const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'draft', label: 'Draft' },
  { id: 'open', label: 'Open' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'paid', label: 'Paid' },
];

/** The columns of the table with the title of each header cell, from left to right. */
const COLUMNS = [
  { id: 'number', title: 'Invoice' },
  { id: 'customer', title: 'Customer' },
  { id: 'due', title: 'Due' },
  { id: 'status', title: 'Status' },
  { id: 'amount', title: 'Amount' },
];

/** The label and the tone of the badge of each status that a row shows. */
const BADGES = {
  draft: { label: 'Draft', tone: 'neutral' },
  open: { label: 'Open', tone: 'info' },
  overdue: { label: 'Overdue', tone: 'danger' },
  paid: { label: 'Paid', tone: 'success' },
};

/** The highest count of days that a late note writes as a number. */
const LATE_NOTE_LIMIT = 90;

/** Returns a known filter. A filter that is missing or unknown gives `all`. */
function filterOf(filter) {
  return FILTERS.some((known) => known.id === filter) ? filter : 'all';
}

/** Returns the digits of an invoice number as a number, or null when the text has no digit. */
function ordinalOf(number) {
  const digits = /\d+/.exec(String(number));
  return digits === null ? null : Number(digits[0]);
}

/** Compares two texts by their characters. */
function compareText(left, right) {
  if (left < right) return -1;
  return left > right ? 1 : 0;
}

/** Compares two invoice numbers, lowest first. `INV-999` comes before `INV-1000`. */
function compareNumbers(left, right) {
  const leftOrdinal = ordinalOf(left);
  const rightOrdinal = ordinalOf(right);
  if (leftOrdinal !== null && rightOrdinal !== null && leftOrdinal !== rightOrdinal) return leftOrdinal - rightOrdinal;
  return compareText(String(left), String(right));
}

/**
 * Returns the status that the list shows for an invoice on one day. An open invoice is overdue
 * when its due date is before that day. An invoice that is due on that day stays open.
 */
export function invoiceStatus(invoice, today) {
  if (invoice.status === 'open' && daysBetween(invoice.dueOn, today) > 0) return 'overdue';
  return invoice.status;
}

/**
 * Tells if the list shows an invoice under a filter on one day. A void invoice never shows.
 * The Open filter also shows the overdue invoices. An unknown filter shows as All.
 */
export function matchesFilter(invoice, filter, today) {
  const status = invoiceStatus(invoice, today);
  if (status === 'void') return false;
  const known = filterOf(filter);
  if (known === 'all') return true;
  if (known === 'open') return status === 'open' || status === 'overdue';
  return status === known;
}

/**
 * Returns a new list of the invoices in the order of the rows: the earliest due date first.
 * Two invoices with the same due date are in the order of their invoice numbers.
 */
export function sortInvoices(invoices) {
  return [...invoices].sort((left, right) => compareText(left.dueOn, right.dueOn) || compareNumbers(left.number, right.number));
}

/**
 * Returns the late note of an invoice on one day, such as `27d overdue`. Above 90 days the note
 * reads `90d+ overdue`. An invoice that is not overdue gives an empty text.
 */
export function lateNote(invoice, today) {
  if (invoiceStatus(invoice, today) !== 'overdue') return '';
  const days = daysBetween(invoice.dueOn, today);
  return days > LATE_NOTE_LIMIT ? `${LATE_NOTE_LIMIT}d+ overdue` : `${days}d overdue`;
}

/** Returns the filter bar. The chip of the current filter is the selected chip. */
function renderFilters(current) {
  const chips = FILTERS.map((filter) => chip({ label: filter.label, href: filterHref(filter.id), selected: filter.id === current }));
  return `<nav class="invoice-list__filters" data-region="invoice-filters" aria-label="Invoice status">${chips.join('')}</nav>`;
}

/** Returns the header cell of one column. */
function renderHead(column) {
  return `<th class="invoice-list__head" data-col="${column.id}" scope="col">${column.title}</th>`;
}

/** Returns one body cell of a column. `content` is HTML. */
function renderCell(column, content) {
  return `<td class="invoice-list__cell" data-col="${column}">${content}</td>`;
}

/** Returns the content of the Due cell: the due date, and the late note of an overdue invoice. */
function renderDue(invoice, today) {
  const note = lateNote(invoice, today);
  const day = escapeHtml(formatDay(invoice.dueOn));
  return note === '' ? day : `${day} <span class="invoice-list__late">${escapeHtml(note)}</span>`;
}

/** Returns the row of one invoice on one day. */
function renderRow(invoice, today) {
  const status = invoiceStatus(invoice, today);
  const link = `<a class="invoice-list__link" href="${escapeHtml(invoiceHref(invoice.id))}">${escapeHtml(invoice.number)}</a>`;
  return [
    `<tr class="invoice-list__row" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${escapeHtml(status)}">`,
    renderCell('number', link),
    renderCell('customer', escapeHtml(invoice.customer)),
    renderCell('due', renderDue(invoice, today)),
    renderCell('status', badge(BADGES[status] ?? { label: status })),
    renderCell('amount', escapeHtml(formatMoney(invoice.totalMinor, invoice.currency))),
    '</tr>',
  ].join('');
}

/** Returns the table of the rows of some invoices on one day. */
function renderTable(invoices, today) {
  return [
    '<table class="invoice-list__table">',
    `<thead><tr>${COLUMNS.map(renderHead).join('')}</tr></thead>`,
    `<tbody>${invoices.map((invoice) => renderRow(invoice, today)).join('')}</tbody>`,
    '</table>',
  ].join('');
}

/** Returns the block that shows in place of the table when no invoice is under the filter. */
function renderEmpty() {
  return `<div class="invoice-list__empty" data-state="empty">${emptyState({ title: 'No invoices', body: 'No invoice has this status.' })}</div>`;
}

/**
 * Returns the HTML of the invoice list: the filter chips, and the table or the empty state.
 * `options.filter` is the status filter and `options.today` is the day that the list shows.
 */
export function renderInvoiceList(invoices, options = {}) {
  const { today = todayIso() } = options;
  const filter = filterOf(options.filter);
  const shown = sortInvoices(invoices.filter((invoice) => matchesFilter(invoice, filter, today)));
  return [
    '<div class="invoice-list" data-region="invoices">',
    renderFilters(filter),
    shown.length === 0 ? renderEmpty() : renderTable(shown, today),
    '</div>',
  ].join('');
}
