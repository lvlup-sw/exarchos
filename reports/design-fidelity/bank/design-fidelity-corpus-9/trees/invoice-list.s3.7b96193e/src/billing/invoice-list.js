/** The invoice list of the billing area: the status filters, and the table of invoices or the empty state. */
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

/** The columns of the table, from left to right. */
const COLUMNS = [
  { id: 'number', label: 'Invoice' },
  { id: 'customer', label: 'Customer' },
  { id: 'due', label: 'Due' },
  { id: 'status', label: 'Status' },
  { id: 'amount', label: 'Amount' },
];

/** The tone and the label of the badge of each status that a row shows. */
const BADGES = {
  draft: { tone: 'neutral', label: 'Draft' },
  open: { tone: 'info', label: 'Open' },
  overdue: { tone: 'danger', label: 'Overdue' },
  paid: { tone: 'success', label: 'Paid' },
};

/** The highest count of days that the late note writes as a number. */
const LATE_NOTE_LIMIT = 90;

/** Returns a known filter. A filter that is missing or unknown gives `all`. */
function filterOf(filter) {
  return FILTERS.some((known) => known.id === filter) ? filter : 'all';
}

/** Returns the count of days that an open invoice is past its due date. The count is 0 or less when it is not late. */
function daysLate(invoice, today) {
  return invoice.status === 'open' ? daysBetween(invoice.dueOn, today) : 0;
}

/** Returns the status that the list shows for an invoice on one day. An open invoice is overdue after its due date. */
export function invoiceStatus(invoice, today) {
  return daysLate(invoice, today) > 0 ? 'overdue' : invoice.status;
}

/** Tells if the list shows an invoice under a filter on one day. A void invoice never shows, and Open includes overdue. */
export function matchesFilter(invoice, filter, today) {
  const status = invoiceStatus(invoice, today);
  if (status === 'void') return false;
  const known = filterOf(filter);
  if (known === 'all') return true;
  if (known === 'open') return status === 'open' || status === 'overdue';
  return status === known;
}

/** Returns a new list of the invoices in the order of the list: the due dates first, then the invoice numbers. */
export function sortInvoices(invoices) {
  return [...invoices].sort((left, right) => {
    if (left.dueOn !== right.dueOn) return left.dueOn < right.dueOn ? -1 : 1;
    return left.number.localeCompare(right.number, 'en', { numeric: true });
  });
}

/** Returns the late note of an invoice on one day, or an empty text when the invoice is not overdue. */
export function lateNote(invoice, today) {
  const days = daysLate(invoice, today);
  if (days <= 0) return '';
  return days > LATE_NOTE_LIMIT ? `${LATE_NOTE_LIMIT}d+ overdue` : `${days}d overdue`;
}

/** Returns the filter bar. The chip of the current filter is the selected chip. */
function renderFilters(current) {
  const chips = FILTERS.map((filter) => chip({ label: filter.label, href: filterHref(filter.id), selected: filter.id === current }));
  return `<nav class="invoice-list__filters" data-region="invoice-filters" aria-label="Invoice status">${chips.join('')}</nav>`;
}

/** Returns the status badge of a row. */
function renderBadge(status) {
  return badge(BADGES[status] ?? { tone: 'neutral', label: status });
}

/** Returns the content of the Due cell: the due date, and the late note of an overdue invoice. */
function renderDue(invoice, today) {
  const day = `<time datetime="${escapeHtml(invoice.dueOn)}">${escapeHtml(formatDay(invoice.dueOn))}</time>`;
  const note = lateNote(invoice, today);
  return note === '' ? day : `${day} <span class="invoice-list__note">${escapeHtml(note)}</span>`;
}

/** Returns one body cell of a column. `content` is HTML. */
function cell(column, content) {
  return `<td class="invoice-list__cell" data-col="${column}">${content}</td>`;
}

/** Returns the row of one invoice. */
function renderRow(invoice, today) {
  const status = invoiceStatus(invoice, today);
  const link = `<a class="invoice-list__link" href="${escapeHtml(invoiceHref(invoice.id))}">${escapeHtml(invoice.number)}</a>`;
  return [
    `<tr class="invoice-list__row" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${escapeHtml(status)}">`,
    cell('number', link),
    cell('customer', escapeHtml(invoice.customer)),
    cell('due', renderDue(invoice, today)),
    cell('status', renderBadge(status)),
    cell('amount', escapeHtml(formatMoney(invoice.totalMinor, invoice.currency))),
    '</tr>',
  ].join('');
}

/** Returns the table of the invoices, which are in the order of the rows. */
function renderTable(invoices, today) {
  const heads = COLUMNS.map((column) => `<th class="invoice-list__head" scope="col" data-col="${column.id}">${column.label}</th>`);
  const rows = invoices.map((invoice) => renderRow(invoice, today));
  return [
    '<table class="invoice-list__table">',
    `<thead><tr>${heads.join('')}</tr></thead>`,
    `<tbody>${rows.join('')}</tbody>`,
    '</table>',
  ].join('');
}

/** Returns the empty state, which shows in place of the table. */
function renderEmpty() {
  const block = emptyState({ title: 'No invoices', body: 'No invoice has this status.' });
  return `<div class="invoice-list__empty" data-state="empty">${block}</div>`;
}

/** Returns the HTML of the invoice list: the filter chips, and the table or the empty state. */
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
