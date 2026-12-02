/** The invoice list of the billing area: status filters, the table and the empty state. */
import { daysBetween, formatDay } from '#dates';
import { badge, chip, emptyState, escapeHtml } from '#kit';
import { formatMoney } from '#money';

import { filterHref, invoiceHref } from '../app/routes.js';
import { joinLines } from '../lib/html.js';

/** The filters of the list, in the order of the chips. */
const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'draft', label: 'Draft' },
  { id: 'open', label: 'Open' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'paid', label: 'Paid' },
];

/** The label and the badge tone of each status that a row shows. */
const STATUS_BADGES = {
  draft: { label: 'Draft', tone: 'neutral' },
  open: { label: 'Open', tone: 'info' },
  overdue: { label: 'Overdue', tone: 'danger' },
  paid: { label: 'Paid', tone: 'success' },
};

/** The columns of the table, in order. */
const COLUMNS = [
  { id: 'number', label: 'Invoice' },
  { id: 'customer', label: 'Customer' },
  { id: 'due', label: 'Due' },
  { id: 'status', label: 'Status' },
  { id: 'amount', label: 'Amount' },
];

/** The count of days after which the late note stops counting. */
const LATE_NOTE_CAP = 90;

/** Returns the count of days that an invoice is late on one day, or 0 when it is not late. */
function daysLate(invoice, today) {
  if (invoice.status !== 'open') return 0;
  return Math.max(0, daysBetween(invoice.dueOn, today));
}

/** Returns the status that the list shows for an invoice on one day. */
export function invoiceStatus(invoice, today) {
  return daysLate(invoice, today) > 0 ? 'overdue' : invoice.status;
}

/** Returns the id of a known filter. A missing or unknown filter gives `all`. */
function knownFilter(filter) {
  return FILTERS.some((entry) => entry.id === filter) ? filter : 'all';
}

/** Tells if the list shows an invoice under a filter on one day. A void invoice is never in the list. */
export function matchesFilter(invoice, filter, today) {
  const status = invoiceStatus(invoice, today);
  if (status === 'void') return false;
  const wanted = knownFilter(filter);
  return wanted === 'all' || wanted === status;
}

/** Returns a new list of the invoices in the order of the list: the earliest due date first. */
export function sortInvoices(invoices) {
  return [...invoices].sort(
    (left, right) => left.dueOn.localeCompare(right.dueOn) || left.number.localeCompare(right.number),
  );
}

/** Returns the late note of an invoice on one day, or an empty text. */
export function lateNote(invoice, today) {
  const days = daysLate(invoice, today);
  if (days === 0) return '';
  return days > LATE_NOTE_CAP ? `${LATE_NOTE_CAP}d+ overdue` : `${days}d overdue`;
}

/** Returns the filter bar. */
function renderFilters(selected) {
  const chips = FILTERS.map((entry) => chip({ label: entry.label, href: filterHref(entry.id), selected: entry.id === selected }));
  return `<nav class="invoice-filters" data-region="invoice-filters" aria-label="Invoice status">${chips.join('')}</nav>`;
}

/** Returns one cell of a row. */
function cell(column, content, className = '') {
  const attribute = className === '' ? '' : ` class="${className}"`;
  return `<td${attribute} data-col="${column}">${content}</td>`;
}

/** Returns one row of the table. */
function renderRow(invoice, today) {
  const status = invoiceStatus(invoice, today);
  const note = lateNote(invoice, today);
  const due = `${formatDay(invoice.dueOn)}${note === '' ? '' : ` <span class="invoice-list__note">${escapeHtml(note)}</span>`}`;
  return [
    `<tr data-invoice-id="${escapeHtml(invoice.id)}" data-status="${status}">`,
    cell('number', `<a href="${escapeHtml(invoiceHref(invoice.id))}">${escapeHtml(invoice.number)}</a>`),
    cell('customer', escapeHtml(invoice.customer)),
    cell('due', due),
    cell('status', badge(STATUS_BADGES[status])),
    cell('amount', escapeHtml(formatMoney(invoice.totalMinor, invoice.currency))),
    '</tr>',
  ].join('');
}

/** Returns the table of the rows. */
function renderTable(rows, today) {
  const head = COLUMNS.map((column) => `<th data-col="${column.id}">${column.label}</th>`).join('');
  return [
    '<table id="statement-table" class="invoice-list__table">',
    `<thead><tr>${head}</tr></thead>`,
    `<tbody>${rows.map((invoice) => renderRow(invoice, today)).join('')}</tbody>`,
    '</table>',
  ].join('');
}

/** Returns the HTML of the invoice list: the filter chips, and the table or the empty state. */
export function renderInvoiceList(invoices, options = {}) {
  const { today, filter } = options;
  const selected = knownFilter(filter);
  const rows = sortInvoices(invoices.filter((invoice) => matchesFilter(invoice, selected, today)));
  const body =
    rows.length === 0
      ? `<div id="statement-table" class="invoice-list__empty" data-state="empty">${emptyState({ title: 'No invoices', body: 'No invoice has this status.' })}</div>`
      : renderTable(rows, today);
  return joinLines(['<div class="invoice-list" data-region="invoices">', renderFilters(selected), body, '</div>']);
}
