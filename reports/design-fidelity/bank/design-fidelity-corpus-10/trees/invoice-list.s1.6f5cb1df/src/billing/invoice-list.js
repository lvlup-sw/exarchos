/** The invoice list of the billing area: status filters, rows in due order and a late note. */
import { daysBetween, formatDay } from '#dates';
import { badge, chip, emptyState } from '#kit';
import { formatMoney } from '#money';

import { filterHref, invoiceHref } from '../app/routes.js';
import { classNames } from '../lib/html.js';

/** The filters of the list, in the order of the chips. */
const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'draft', label: 'Draft' },
  { id: 'open', label: 'Open' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'paid', label: 'Paid' },
];

/** The tone and the text of the badge of each status. */
const BADGES = {
  draft: { tone: 'neutral', label: 'Draft' },
  open: { tone: 'info', label: 'Open' },
  overdue: { tone: 'danger', label: 'Overdue' },
  paid: { tone: 'success', label: 'Paid' },
};

/** The count of days above which the late note stops counting. */
const NOTE_CAP = 90;

/** Returns the filter id, or `all` for a missing or unknown filter. */
function knownFilter(filter) {
  return FILTERS.some((entry) => entry.id === filter) ? filter : 'all';
}

/** Returns the status that the list shows for an invoice on one day. */
export function invoiceStatus(invoice, today) {
  if (invoice.status === 'open' && daysBetween(invoice.dueOn, today) > 0) return 'overdue';
  return invoice.status;
}

/** Tells if the list shows an invoice under a filter on one day. */
export function matchesFilter(invoice, filter, today) {
  const status = invoiceStatus(invoice, today);
  if (status === 'void') return false;
  const id = knownFilter(filter);
  if (id === 'all') return true;
  if (id === 'open') return status === 'open' || status === 'overdue';
  return status === id;
}

/** Returns a new list of the invoices in the order of the list. */
export function sortInvoices(invoices) {
  return [...invoices].sort(
    (left, right) =>
      left.dueOn.localeCompare(right.dueOn) ||
      left.number.localeCompare(right.number, 'en', { numeric: true }),
  );
}

/** Returns the late note of an invoice on one day, or an empty text. */
export function lateNote(invoice, today) {
  if (invoiceStatus(invoice, today) !== 'overdue') return '';
  const days = daysBetween(invoice.dueOn, today);
  return days > NOTE_CAP ? `${NOTE_CAP}d+ overdue` : `${days}d overdue`;
}

/** Returns the HTML of the filter chips. */
function renderFilters(current) {
  const chips = FILTERS.map((entry) => chip({ label: entry.label, href: filterHref(entry.id), selected: entry.id === current }));
  return `<div class="invoice-list__filters" data-region="invoice-filters">${chips.join('')}</div>`;
}

/** Returns the HTML of one row of the table. */
function renderRow(invoice, today) {
  const status = invoiceStatus(invoice, today);
  const note = lateNote(invoice, today);
  const noteHtml = note === '' ? '' : ` <span class="invoice-list__note">${note}</span>`;
  return [
    `<tr class="${classNames('invoice-list__row', status === 'overdue' && 'invoice-list__row--late')}" data-invoice-id="${invoice.id}" data-status="${status}">`,
    `<td data-col="number"><a class="invoice-list__link" href="${invoiceHref(invoice.id)}">${invoice.number}</a></td>`,
    `<td data-col="customer">${invoice.customer}</td>`,
    `<td class="invoice-list__due" data-col="due">${formatDay(invoice.dueOn)}${noteHtml}</td>`,
    `<td data-col="status">${badge(BADGES[status])}</td>`,
    `<td class="invoice-list__amount" data-col="amount">${formatMoney(invoice.totalMinor, invoice.currency)}</td>`,
    '</tr>',
  ].join('');
}

/** Returns the HTML of the table of the rows. */
function renderTable(invoices, today) {
  return [
    '<table class="invoice-list__table">',
    '<thead><tr>',
    '<th data-col="number">Invoice</th>',
    '<th data-col="customer">Customer</th>',
    '<th data-col="due">Due</th>',
    '<th data-col="status">Status</th>',
    '<th class="invoice-list__amount" data-col="amount">Amount</th>',
    '</tr></thead>',
    `<tbody>${invoices.map((invoice) => renderRow(invoice, today)).join('')}</tbody>`,
    '</table>',
  ].join('');
}

/** Returns the HTML of the invoice list: the filter chips, and the table or the empty state. */
export function renderInvoiceList(invoices, options = {}) {
  const { today, filter } = options;
  const current = knownFilter(filter);
  const rows = sortInvoices(invoices.filter((invoice) => matchesFilter(invoice, current, today)));
  const body =
    rows.length === 0
      ? `<div class="invoice-list__empty" data-state="empty">${emptyState({ title: 'No invoices', body: 'No invoice has this status.' })}</div>`
      : renderTable(rows, today);
  return `<div class="invoice-list" data-region="invoices">${renderFilters(current)}${body}</div>`;
}
