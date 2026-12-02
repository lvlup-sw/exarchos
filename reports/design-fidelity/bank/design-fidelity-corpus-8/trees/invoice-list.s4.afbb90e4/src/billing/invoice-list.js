/** The invoice list of the billing area: the filter chips, and the table or the empty state. */
import { daysBetween, formatDay } from '#dates';
import { badge, chip, emptyState, escapeHtml } from '#kit';
import { formatMoney } from '#money';

import { filterHref, invoiceHref } from '../app/routes.js';
import { classNames } from '../lib/html.js';

/** The filters of the filter bar, in the order of the chips. */
export const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'draft', label: 'Draft' },
  { id: 'open', label: 'Open' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'paid', label: 'Paid' },
];

/** The label and the badge tone of each status that a row shows. */
const STATUS_BADGE = {
  draft: { label: 'Draft', tone: 'neutral' },
  open: { label: 'Open', tone: 'info' },
  overdue: { label: 'Overdue', tone: 'danger' },
  paid: { label: 'Paid', tone: 'success' },
};

/** The count of late days above which the late note shows a cap. */
const LATE_CAP_DAYS = 90;

/** The columns of the table, from left to right. */
const COLUMNS = [
  { id: 'number', label: 'Invoice' },
  { id: 'customer', label: 'Customer' },
  { id: 'due', label: 'Due' },
  { id: 'status', label: 'Status' },
  { id: 'amount', label: 'Amount' },
];

/** Returns a known filter. A missing or unknown filter gives `all`. */
export function normalizeFilter(filter) {
  return FILTERS.some((entry) => entry.id === filter) ? filter : 'all';
}

/**
 * Returns the status that the list shows for an invoice on one day. An open invoice is overdue
 * only from the day after its due date. The record status decides each other status.
 */
export function invoiceStatus(invoice, today) {
  if (invoice.status === 'open' && daysBetween(invoice.dueOn, today) > 0) return 'overdue';
  return invoice.status;
}

/**
 * Tells if the list shows an invoice under a filter on one day. The Open filter shows each
 * invoice with the record status `open`, overdue or not. No filter shows a void invoice.
 */
export function matchesFilter(invoice, filter, today) {
  if (invoice.status === 'void') return false;
  const known = normalizeFilter(filter);
  if (known === 'all') return true;
  if (known === 'open') return invoice.status === 'open';
  return invoiceStatus(invoice, today) === known;
}

/** Returns a new list of the invoices by due date, earliest first. The lower invoice number goes first on a tie. */
export function sortInvoices(invoices) {
  return [...invoices].sort(
    (left, right) => left.dueOn.localeCompare(right.dueOn) || left.number.localeCompare(right.number, 'en', { numeric: true }),
  );
}

/** Returns the late note of an invoice on one day, or an empty text. */
export function lateNote(invoice, today) {
  if (invoiceStatus(invoice, today) !== 'overdue') return '';
  const days = daysBetween(invoice.dueOn, today);
  return days > LATE_CAP_DAYS ? `${LATE_CAP_DAYS}d+ overdue` : `${days}d overdue`;
}

/** Returns the filter bar with one chip for each filter. */
function renderFilters(current) {
  const chips = FILTERS.map((entry) => chip({ label: entry.label, href: filterHref(entry.id), selected: entry.id === current }));
  return `<nav class="invoice-list__filters" data-region="invoice-filters" aria-label="Status filter">${chips.join('')}</nav>`;
}

/** Returns the header row of the table. */
function renderHead() {
  const cells = COLUMNS.map(
    (column) => `<th scope="col" class="invoice-list__cell invoice-list__cell--${column.id}" data-col="${column.id}">${column.label}</th>`,
  );
  return `<thead><tr>${cells.join('')}</tr></thead>`;
}

/** Returns one row of the table for an invoice on one day. The amount is the invoice total. */
function renderRow(invoice, today) {
  const status = invoiceStatus(invoice, today);
  const note = lateNote(invoice, today);
  const due = note === '' ? formatDay(invoice.dueOn) : `${formatDay(invoice.dueOn)} <span class="invoice-list__late-note">${escapeHtml(note)}</span>`;
  const cells = [
    `<td class="invoice-list__cell invoice-list__cell--number" data-col="number"><a class="invoice-list__link" href="${escapeHtml(invoiceHref(invoice.id))}">${escapeHtml(invoice.number)}</a></td>`,
    `<td class="invoice-list__cell invoice-list__cell--customer" data-col="customer">${escapeHtml(invoice.customer)}</td>`,
    `<td class="invoice-list__cell invoice-list__cell--due" data-col="due">${due}</td>`,
    `<td class="invoice-list__cell invoice-list__cell--status" data-col="status">${badge(STATUS_BADGE[status] ?? { tone: 'neutral', label: status })}</td>`,
    `<td class="invoice-list__cell invoice-list__cell--amount" data-col="amount">${formatMoney(invoice.totalMinor, invoice.currency)}</td>`,
  ];
  const rowClass = classNames('invoice-list__row', status === 'overdue' && 'invoice-list__row--late');
  return `<tr class="${rowClass}" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${escapeHtml(status)}">${cells.join('')}</tr>`;
}

/** Returns the HTML of the invoice list: the filter chips, and the table or the empty state. */
export function renderInvoiceList(invoices, options = {}) {
  const { today } = options;
  const filter = normalizeFilter(options.filter);
  const shown = sortInvoices(invoices.filter((invoice) => matchesFilter(invoice, filter, today)));
  const body =
    shown.length === 0
      ? `<div class="invoice-list__empty" data-state="empty">${emptyState({ title: 'No invoices', body: 'No invoice has this status.' })}</div>`
      : `<table class="invoice-list__table">${renderHead()}<tbody>${shown.map((invoice) => renderRow(invoice, today)).join('')}</tbody></table>`;
  return `<div class="invoice-list" data-region="invoices">${renderFilters(filter)}${body}</div>`;
}
