/** The invoice list of the billing area: the filter chips, and the table or the empty state. */
import { daysBetween, formatDay } from '#dates';
import { badge, chip, emptyState, escapeHtml } from '#kit';
import { formatMoney } from '#money';

import { filterHref, invoiceHref } from '../app/routes.js';
import { classNames, joinLines } from '../lib/html.js';

/** The filters of the list, in the order of the chips. */
const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'draft', label: 'Draft' },
  { id: 'open', label: 'Open' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'paid', label: 'Paid' },
];

/** The text and the badge tone of each status. */
const STATUS_BADGES = {
  draft: { label: 'Draft', tone: 'neutral' },
  open: { label: 'Open', tone: 'info' },
  overdue: { label: 'Overdue', tone: 'danger' },
  paid: { label: 'Paid', tone: 'success' },
  void: { label: 'Void', tone: 'neutral' },
};

/** The count of days after which the late note stops counting. */
const LATE_NOTE_CAP = 90;

/** The columns of the table, in order. */
const COLUMNS = [
  { id: 'number', title: 'Invoice' },
  { id: 'customer', title: 'Customer' },
  { id: 'due', title: 'Due' },
  { id: 'status', title: 'Status' },
  { id: 'amount', title: 'Amount' },
];

/** Returns the filter id for a value. A missing or unknown value gives `all`. */
function normalizeFilter(filter) {
  return FILTERS.some((entry) => entry.id === filter) ? filter : 'all';
}

/** Returns the status that the list shows for an invoice on one day. An open invoice past its due day is overdue. */
export function invoiceStatus(invoice, today) {
  if (invoice.status === 'open' && daysBetween(invoice.dueOn, today) > 0) return 'overdue';
  return invoice.status;
}

/** Tells if the list shows an invoice under a filter on one day. The All filter hides void invoices. */
export function matchesFilter(invoice, filter, today) {
  const status = invoiceStatus(invoice, today);
  const wanted = normalizeFilter(filter);
  return wanted === 'all' ? status !== 'void' : status === wanted;
}

/** Returns a new list of the invoices in the order of the list: due date first, then invoice number. */
export function sortInvoices(invoices) {
  return [...invoices].sort((left, right) => left.dueOn.localeCompare(right.dueOn) || left.number.localeCompare(right.number));
}

/** Returns the late note of an invoice on one day, or an empty text. */
export function lateNote(invoice, today) {
  if (invoiceStatus(invoice, today) !== 'overdue') return '';
  const days = daysBetween(invoice.dueOn, today);
  return days > LATE_NOTE_CAP ? `${LATE_NOTE_CAP}d+ overdue` : `${days}d overdue`;
}

/** Returns the filter chips. */
function renderFilters(selected) {
  const chips = FILTERS.map((entry) => chip({ label: entry.label, href: filterHref(entry.id), selected: entry.id === selected }));
  return `<nav class="invoice-filters" data-region="invoice-filters" aria-label="Invoice filters">${chips.join('')}</nav>`;
}

/** Returns one row of the table. */
function renderRow(invoice, today) {
  const status = invoiceStatus(invoice, today);
  const note = lateNote(invoice, today);
  const noteHtml = note === '' ? '' : ` <span class="invoice-list__note">${escapeHtml(note)}</span>`;
  const shown = STATUS_BADGES[status];
  return [
    `<tr class="${classNames('invoice-list__row', status === 'overdue' && 'invoice-list__row--overdue')}" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${status}">`,
    `<td data-col="number"><a href="${escapeHtml(invoiceHref(invoice.id))}">${escapeHtml(invoice.number)}</a></td>`,
    `<td data-col="customer">${escapeHtml(invoice.customer)}</td>`,
    `<td class="invoice-list__due" data-col="due">${formatDay(invoice.dueOn)}${noteHtml}</td>`,
    `<td data-col="status">${badge(shown)}</td>`,
    `<td data-col="amount">${formatMoney(invoice.totalMinor, invoice.currency)}</td>`,
    '</tr>',
  ].join('');
}

/** Returns the table of the invoices. */
function renderTable(invoices, today) {
  const heads = COLUMNS.map((column) => `<th data-col="${column.id}">${column.title}</th>`).join('');
  return [
    '<table class="invoice-list__table">',
    `<thead><tr>${heads}</tr></thead>`,
    `<tbody>${invoices.map((invoice) => renderRow(invoice, today)).join('')}</tbody>`,
    '</table>',
  ].join('');
}

/** Returns the HTML of the invoice list: the filter chips, and the table or the empty state. */
export function renderInvoiceList(invoices, options = {}) {
  const { today, filter } = options;
  const selected = normalizeFilter(filter);
  const shown = sortInvoices(invoices.filter((invoice) => matchesFilter(invoice, selected, today)));
  const body =
    shown.length === 0
      ? `<div class="invoice-list__empty" data-state="empty">${emptyState({ title: 'No invoices', body: 'No invoice has this status.' })}</div>`
      : renderTable(shown, today);
  return joinLines([
    '<div id="statement-table" class="invoice-list" data-region="invoices">',
    renderFilters(selected),
    body,
    '</div>',
  ]);
}
