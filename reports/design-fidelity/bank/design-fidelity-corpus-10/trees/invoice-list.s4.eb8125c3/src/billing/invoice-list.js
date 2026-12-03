/** The invoice list of the billing area: the status filter chips, and the table of invoices or the empty state. */
import { daysBetween, formatDay, todayIso } from '#dates';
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

/** The count of late days above which the late note stops counting. */
const LATE_NOTE_LIMIT = 90;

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

/** Returns the status that the list shows for an invoice on one day. An open invoice is overdue after its due day. */
export function invoiceStatus(invoice, today) {
  if (invoice.status === 'open' && daysBetween(invoice.dueOn, today) > 0) return 'overdue';
  return invoice.status;
}

/** Tells if the list shows an invoice under a filter on one day. The list never shows a void invoice. */
export function matchesFilter(invoice, filter, today) {
  const status = invoiceStatus(invoice, today);
  if (status === 'void') return false;
  const known = normalizeFilter(filter);
  return known === 'all' || known === status;
}

/** Returns a new list of the invoices in the order of their due dates, earliest first. The invoice number breaks a tie. */
export function sortInvoices(invoices) {
  return [...invoices].sort((left, right) => left.dueOn.localeCompare(right.dueOn) || left.number.localeCompare(right.number));
}

/** Returns the late note of an invoice on one day, or an empty text when the invoice is not overdue. */
export function lateNote(invoice, today) {
  if (invoiceStatus(invoice, today) !== 'overdue') return '';
  const days = daysBetween(invoice.dueOn, today);
  return days > LATE_NOTE_LIMIT ? `${LATE_NOTE_LIMIT}d+ overdue` : `${days}d overdue`;
}

/** Returns the filter bar with one chip for each filter. */
function renderFilters(filter) {
  const chips = FILTERS.map((entry) => chip({ label: entry.label, href: filterHref(entry.id), selected: entry.id === filter }));
  return `<nav class="invoice-list__filters" data-region="invoice-filters" aria-label="Invoice status">${chips.join('')}</nav>`;
}

/** Returns one body cell. `content` is HTML. */
function cell(column, content) {
  return `<td class="invoice-list__cell invoice-list__cell--${column}" data-col="${column}">${content}</td>`;
}

/** Returns the row of one invoice on one day. */
function renderRow(invoice, today) {
  const status = invoiceStatus(invoice, today);
  const note = lateNote(invoice, today);
  const due = escapeHtml(formatDay(invoice.dueOn)) + (note === '' ? '' : ` <span class="invoice-list__late-note">${escapeHtml(note)}</span>`);
  const rowClass = status === 'overdue' ? 'invoice-list__row invoice-list__row--overdue' : 'invoice-list__row';
  return [
    `<tr class="${rowClass}" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${escapeHtml(status)}">`,
    cell('number', `<a class="invoice-list__link" href="${escapeHtml(invoiceHref(invoice.id))}">${escapeHtml(invoice.number)}</a>`),
    cell('customer', escapeHtml(invoice.customer)),
    cell('due', due),
    cell('status', badge(STATUS_BADGES[status] ?? { label: status, tone: 'neutral' })),
    cell('amount', escapeHtml(formatMoney(invoice.totalMinor, invoice.currency))),
    '</tr>',
  ].join('');
}

/** Returns the table of the invoices on one day. */
function renderTable(invoices, today) {
  const headers = COLUMNS.map(
    (column) => `<th class="invoice-list__head invoice-list__head--${column.id}" data-col="${column.id}" scope="col">${column.label}</th>`,
  );
  return [
    '<table class="invoice-list__table">',
    `<thead><tr>${headers.join('')}</tr></thead>`,
    `<tbody>${invoices.map((invoice) => renderRow(invoice, today)).join('')}</tbody>`,
    '</table>',
  ].join('');
}

/** Returns the empty state of a filter with no invoice. */
function renderEmpty() {
  return `<div class="invoice-list__empty" data-state="empty">${emptyState({ title: 'No invoices', body: 'No invoice has this status.' })}</div>`;
}

/**
 * Returns the HTML of the invoice list: the filter chips, and the table or the empty state.
 * `options.filter` is the status filter, and `options.today` is the day that the list shows.
 * The root keeps the anchor `statement-table`, because help articles link to it.
 */
export function renderInvoiceList(invoices, options = {}) {
  const filter = normalizeFilter(options.filter);
  const today = options.today ?? todayIso();
  const shown = sortInvoices(invoices.filter((invoice) => matchesFilter(invoice, filter, today)));
  return [
    `<div id="statement-table" class="invoice-list" data-region="invoices" data-filter="${filter}">`,
    renderFilters(filter),
    shown.length === 0 ? renderEmpty() : renderTable(shown, today),
    '</div>',
  ].join('');
}
