/** The invoice list of the billing area: the filter chips, and the table or the empty state. */
import { daysBetween, formatDay, todayIso } from '#dates';
import { badge, chip, emptyState, escapeHtml } from '#kit';
import { formatMoney } from '#money';

import { filterHref, invoiceHref } from '../app/routes.js';

/** The filters of the filter bar, in the order of their chips. */
const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'draft', label: 'Draft' },
  { id: 'open', label: 'Open' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'paid', label: 'Paid' },
];

/** The label and the badge tone of each status that a row shows. */
const STATUSES = {
  draft: { label: 'Draft', tone: 'neutral' },
  open: { label: 'Open', tone: 'info' },
  overdue: { label: 'Overdue', tone: 'danger' },
  paid: { label: 'Paid', tone: 'success' },
};

/** The columns of the table, from left to right. */
const COLUMNS = [
  { id: 'number', label: 'Invoice' },
  { id: 'customer', label: 'Customer' },
  { id: 'due', label: 'Due' },
  { id: 'status', label: 'Status' },
  { id: 'amount', label: 'Amount' },
];

/** The highest count of days that the late note writes in full. */
const LATE_NOTE_CAP = 90;

/** Returns a known filter. A filter that is missing or unknown gives `all`. */
function filterOf(filter) {
  return FILTERS.some((known) => known.id === filter) ? filter : 'all';
}

/** Returns the serial of an invoice number, such as 1042 for `INV-1042`, or NaN when it has none. */
function serialOf(number) {
  const match = /(\d+)\D*$/.exec(String(number));
  return match === null ? Number.NaN : Number(match[1]);
}

/** Returns a negative number when the first text sorts first, a positive number when the second does, and 0 for the same text. */
function compareText(left, right) {
  if (left < right) return -1;
  return left > right ? 1 : 0;
}

/** Compares two invoices by due date, earliest first, and then by invoice number, lowest first. */
function compareInvoices(left, right) {
  const byDue = compareText(String(left.dueOn), String(right.dueOn));
  if (byDue !== 0) return byDue;
  const bySerial = serialOf(left.number) - serialOf(right.number);
  if (Number.isFinite(bySerial) && bySerial !== 0) return bySerial;
  return compareText(String(left.number), String(right.number));
}

/** Returns the status that the list shows for an invoice on one day. An open invoice is overdue from the day after its due date. */
export function invoiceStatus(invoice, today) {
  if (invoice.status === 'open' && daysBetween(invoice.dueOn, today) > 0) return 'overdue';
  return invoice.status;
}

/** Tells if the list shows an invoice under a filter on one day. A void invoice shows under no filter, and Open includes overdue. */
export function matchesFilter(invoice, filter, today) {
  const status = invoiceStatus(invoice, today);
  if (status === 'void') return false;
  const current = filterOf(filter);
  if (current === 'all') return true;
  if (current === 'open') return status === 'open' || status === 'overdue';
  return status === current;
}

/** Returns a new list of the invoices in the order of the list. */
export function sortInvoices(invoices) {
  return [...invoices].sort(compareInvoices);
}

/** Returns the late note of an invoice on one day, or an empty text. */
export function lateNote(invoice, today) {
  if (invoiceStatus(invoice, today) !== 'overdue') return '';
  const days = daysBetween(invoice.dueOn, today);
  return days > LATE_NOTE_CAP ? `${LATE_NOTE_CAP}d+ overdue` : `${days}d overdue`;
}

/** Returns the filter bar, with the chip of the current filter as the selected chip. */
function renderFilters(current) {
  const chips = FILTERS.map((filter) => chip({ label: filter.label, href: filterHref(filter.id), selected: filter.id === current }));
  return `<nav class="invoice-list__filters" data-region="invoice-filters" aria-label="Invoice status">${chips.join('')}</nav>`;
}

/** Returns the status badge of a row. A status with no known label shows its own text in the neutral tone. */
function renderBadge(status) {
  const known = Object.hasOwn(STATUSES, status) ? STATUSES[status] : undefined;
  return known === undefined ? badge({ label: String(status) }) : badge({ tone: known.tone, label: known.label });
}

/** Returns the content of one body cell of an invoice. */
function cellContent(column, invoice, status, today) {
  if (column === 'number') return `<a class="invoice-list__link" href="${escapeHtml(invoiceHref(invoice.id))}">${escapeHtml(invoice.number)}</a>`;
  if (column === 'customer') return escapeHtml(invoice.customer);
  if (column === 'status') return renderBadge(status);
  if (column === 'amount') return formatMoney(invoice.totalMinor, invoice.currency);
  const note = lateNote(invoice, today);
  const day = formatDay(invoice.dueOn);
  return note === '' ? day : `${day} <span class="invoice-list__note">${note}</span>`;
}

/** Returns the row of one invoice. */
function renderRow(invoice, today) {
  const status = invoiceStatus(invoice, today);
  const cells = COLUMNS.map((column) => `<td data-col="${column.id}">${cellContent(column.id, invoice, status, today)}</td>`);
  return `<tr data-invoice-id="${escapeHtml(invoice.id)}" data-status="${escapeHtml(status)}">${cells.join('')}</tr>`;
}

/** Returns the table of the invoices, which are in the order of the rows. */
function renderTable(invoices, today) {
  const headers = COLUMNS.map((column) => `<th scope="col" data-col="${column.id}">${column.label}</th>`);
  const rows = invoices.map((invoice) => renderRow(invoice, today));
  return [
    '<table class="invoice-list__table">',
    `<thead><tr>${headers.join('')}</tr></thead>`,
    `<tbody>${rows.join('')}</tbody>`,
    '</table>',
  ].join('');
}

/** Returns the block that the list shows in place of the table when no invoice is under the filter. */
function renderEmpty() {
  const block = emptyState({ title: 'No invoices', body: 'No invoice has this status.' });
  return `<div class="invoice-list__empty" data-state="empty">${block}</div>`;
}

/** Returns the HTML of the invoice list: the filter chips, and the table or the empty state. */
export function renderInvoiceList(invoices, options = {}) {
  const today = options.today ?? todayIso();
  const filter = filterOf(options.filter);
  const shown = sortInvoices(invoices.filter((invoice) => matchesFilter(invoice, filter, today)));
  return [
    '<div class="invoice-list" data-region="invoices">',
    renderFilters(filter),
    shown.length === 0 ? renderEmpty() : renderTable(shown, today),
    '</div>',
  ].join('');
}
