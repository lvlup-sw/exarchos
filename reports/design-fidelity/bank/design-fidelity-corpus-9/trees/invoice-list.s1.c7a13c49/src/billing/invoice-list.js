/** The invoice list of the billing area: the filter chips, and the table or the empty state. */
import { daysBetween, formatDay } from '#dates';
import { badge, chip, emptyState, escapeHtml } from '#kit';
import { formatMoney } from '#money';

import { filterHref, invoiceHref } from '../app/routes.js';

/** The filters of the list, in the order of the chips. */
const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'draft', label: 'Draft' },
  { id: 'open', label: 'Open' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'paid', label: 'Paid' },
];

/** The text and the badge tone of each status that a row shows. */
const STATUS_VIEW = {
  draft: { label: 'Draft', tone: 'neutral' },
  open: { label: 'Open', tone: 'info' },
  overdue: { label: 'Overdue', tone: 'danger' },
  paid: { label: 'Paid', tone: 'success' },
};

/** The count of days from which the late note stops counting. */
const LATE_NOTE_CAP = 90;

/** The columns of the list, in order. */
const COLUMNS = [
  { id: 'number', title: 'Invoice' },
  { id: 'customer', title: 'Customer' },
  { id: 'due', title: 'Due' },
  { id: 'status', title: 'Status' },
  { id: 'amount', title: 'Amount' },
];

/** Returns the count of days that an open invoice is late on one day. */
function daysLate(invoice, today) {
  return invoice.status === 'open' ? daysBetween(invoice.dueOn, today) : 0;
}

/** Returns the status that the list shows for an invoice on one day. */
export function invoiceStatus(invoice, today) {
  if (invoice.status === 'open' && daysLate(invoice, today) > 0) return 'overdue';
  return invoice.status;
}

/** Returns a known filter id. A missing or unknown filter gives `all`. */
function normalizeFilter(filter) {
  return FILTERS.some((entry) => entry.id === filter) ? filter : 'all';
}

/** Tells if the list shows an invoice under a filter on one day. A void invoice is never in the list. */
export function matchesFilter(invoice, filter, today) {
  const status = invoiceStatus(invoice, today);
  if (status === 'void') return false;
  const id = normalizeFilter(filter);
  return id === 'all' || id === status;
}

/** Returns a new list of the invoices in the order of the list: by due date, then by number. */
export function sortInvoices(invoices) {
  return [...invoices].sort((left, right) => left.dueOn.localeCompare(right.dueOn) || left.number.localeCompare(right.number));
}

/** Returns the late note of an invoice on one day, or an empty text. */
export function lateNote(invoice, today) {
  if (invoiceStatus(invoice, today) !== 'overdue') return '';
  const days = daysLate(invoice, today);
  return days > LATE_NOTE_CAP ? `${LATE_NOTE_CAP}d+ overdue` : `${days}d overdue`;
}

/** Returns the filter bar. */
function renderFilters(current) {
  const chips = FILTERS.map((entry) => chip({ label: entry.label, href: filterHref(entry.id), selected: entry.id === current }));
  return `<nav class="invoice-filters" data-region="invoice-filters" aria-label="Invoice filters">${chips.join('')}</nav>`;
}

/** Returns one row of the table. */
function renderRow(invoice, today) {
  const status = invoiceStatus(invoice, today);
  const view = STATUS_VIEW[status];
  const note = lateNote(invoice, today);
  const noteHtml = note === '' ? '' : ` <span class="invoice-list__note">${escapeHtml(note)}</span>`;
  return [
    `<tr class="invoice-list__row" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${status}">`,
    `<td data-col="number"><a href="${escapeHtml(invoiceHref(invoice.id))}">${escapeHtml(invoice.number)}</a></td>`,
    `<td data-col="customer">${escapeHtml(invoice.customer)}</td>`,
    `<td class="invoice-list__due" data-col="due">${formatDay(invoice.dueOn)}${noteHtml}</td>`,
    `<td data-col="status">${badge({ tone: view.tone, label: view.label })}</td>`,
    `<td data-col="amount">${formatMoney(invoice.totalMinor, invoice.currency)}</td>`,
    '</tr>',
  ].join('');
}

/** Returns the table of the rows. */
function renderTable(rows, today) {
  const head = COLUMNS.map((column) => `<th data-col="${column.id}">${column.title}</th>`).join('');
  return [
    '<table id="statement-table" class="invoice-list__table">',
    `<thead><tr>${head}</tr></thead>`,
    `<tbody>${rows.map((invoice) => renderRow(invoice, today)).join('')}</tbody>`,
    '</table>',
  ].join('');
}

/** Returns the HTML of the invoice list: the filter chips, and the table or the empty state. */
export function renderInvoiceList(invoices, options = {}) {
  const { today } = options;
  const filter = normalizeFilter(options.filter);
  const rows = sortInvoices(invoices.filter((invoice) => matchesFilter(invoice, filter, today)));
  const body =
    rows.length === 0
      ? `<div class="invoice-list__empty" data-state="empty">${emptyState({ title: 'No invoices', body: 'No invoice has this status.' })}</div>`
      : renderTable(rows, today);
  return `<div class="invoice-list" data-region="invoices">${renderFilters(filter)}${body}</div>`;
}
