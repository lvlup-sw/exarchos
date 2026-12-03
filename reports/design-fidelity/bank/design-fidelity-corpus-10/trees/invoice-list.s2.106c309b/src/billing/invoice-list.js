/** The invoice list of the billing area: status filters, rows in due order and the late note. */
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

/** The label and the badge tone of each status. */
const STATUS_VIEW = {
  draft: { label: 'Draft', tone: 'neutral' },
  open: { label: 'Open', tone: 'info' },
  overdue: { label: 'Overdue', tone: 'danger' },
  paid: { label: 'Paid', tone: 'success' },
  void: { label: 'Void', tone: 'neutral' },
};

/** The count of days after which the late note stops counting. */
const NOTE_CAP_DAYS = 90;

/** The columns of the list, in order. */
const COLUMNS = [
  { id: 'number', label: 'Invoice' },
  { id: 'customer', label: 'Customer' },
  { id: 'due', label: 'Due' },
  { id: 'status', label: 'Status' },
  { id: 'amount', label: 'Amount' },
];

/** Returns the status that the list shows for an invoice on one day. */
export function invoiceStatus(invoice, today) {
  if (invoice.status === 'open' && daysBetween(invoice.dueOn, today) > 0) return 'overdue';
  return invoice.status;
}

/** Tells if the list shows an invoice under a filter on one day. */
export function matchesFilter(invoice, filter, today) {
  const status = invoiceStatus(invoice, today);
  if (status === 'void') return false;
  return filter === 'all' || status === filter;
}

/** Returns a new list of the invoices in the order of the list. */
export function sortInvoices(invoices) {
  return [...invoices].sort(
    (left, right) => left.dueOn.localeCompare(right.dueOn) || left.number.localeCompare(right.number),
  );
}

/** Returns the late note of an invoice on one day, or an empty text. */
export function lateNote(invoice, today) {
  if (invoiceStatus(invoice, today) !== 'overdue') return '';
  const days = daysBetween(invoice.dueOn, today);
  return days > NOTE_CAP_DAYS ? `${NOTE_CAP_DAYS}d+ overdue` : `${days}d overdue`;
}

/** Returns the HTML of the filter bar. */
function renderFilters(current) {
  const chips = FILTERS.map((filter) =>
    chip({ label: filter.label, href: filterHref(filter.id), selected: filter.id === current }),
  );
  return `<div class="invoice-filters" data-region="invoice-filters">${chips.join('')}</div>`;
}

/** Returns the HTML of one row. */
function renderRow(invoice, today) {
  const status = invoiceStatus(invoice, today);
  const view = STATUS_VIEW[status];
  const note = lateNote(invoice, today);
  const noteHtml = note === '' ? '' : ` <span class="invoice-list__note">${escapeHtml(note)}</span>`;
  return [
    `<tr class="invoice-list__row" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${status}">`,
    `<td data-col="number"><a class="invoice-list__link" href="${escapeHtml(invoiceHref(invoice.id))}">${escapeHtml(invoice.number)}</a></td>`,
    `<td data-col="customer">${escapeHtml(invoice.customer)}</td>`,
    `<td class="invoice-list__due" data-col="due">${formatDay(invoice.dueOn)}${noteHtml}</td>`,
    `<td data-col="status">${badge({ tone: view.tone, label: view.label })}</td>`,
    `<td class="invoice-list__amount" data-col="amount">${formatMoney(invoice.totalMinor, invoice.currency)}</td>`,
    '</tr>',
  ].join('');
}

/** Returns the HTML of the table of the rows. */
function renderTable(rows, today) {
  const head = COLUMNS.map((column) => `<th data-col="${column.id}">${column.label}</th>`).join('');
  return [
    '<table class="invoice-list__table">',
    `<thead><tr>${head}</tr></thead>`,
    `<tbody>${rows.map((invoice) => renderRow(invoice, today)).join('')}</tbody>`,
    '</table>',
  ].join('');
}

/** Returns the HTML of the invoice list: the filter chips, and the table or the empty state. */
export function renderInvoiceList(invoices, options = {}) {
  const { today } = options;
  const filter = FILTERS.some((entry) => entry.id === options.filter) ? options.filter : 'all';
  const rows = sortInvoices(invoices.filter((invoice) => matchesFilter(invoice, filter, today)));
  const body =
    rows.length === 0
      ? `<div class="invoice-list__empty" data-state="empty">${emptyState({ title: 'No invoices', body: 'No invoice has this status.' })}</div>`
      : renderTable(rows, today);
  return joinLines([
    '<div class="invoice-list" data-region="invoices">',
    renderFilters(filter),
    body,
    '</div>',
  ]);
}
