/** The invoice list of the billing area: the filter chips, and the table or the empty state. */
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

/** The label and the badge tone of each shown status. */
const STATUS = {
  draft: { label: 'Draft', tone: 'neutral' },
  open: { label: 'Open', tone: 'info' },
  overdue: { label: 'Overdue', tone: 'danger' },
  paid: { label: 'Paid', tone: 'success' },
};

/** The count of late days above which the late note stops counting. */
const NOTE_LIMIT = 90;

/** Returns the status that the list shows for an invoice on one day. */
export function invoiceStatus(invoice, today) {
  if (invoice.status === 'open' && daysBetween(invoice.dueOn, today) > 0) return 'overdue';
  return invoice.status;
}

/** Tells if the list shows an invoice under a filter on one day. */
export function matchesFilter(invoice, filter, today) {
  const status = invoiceStatus(invoice, today);
  if (status === 'void') return false;
  if (filter === 'draft' || filter === 'paid' || filter === 'overdue') return status === filter;
  if (filter === 'open') return status === 'open' || status === 'overdue';
  return true;
}

/** Returns a new list of the invoices in the order of the list. */
export function sortInvoices(invoices) {
  return [...invoices].sort((left, right) => {
    if (left.dueOn !== right.dueOn) return left.dueOn < right.dueOn ? -1 : 1;
    if (left.number === right.number) return 0;
    return left.number < right.number ? -1 : 1;
  });
}

/** Returns the late note of an invoice on one day, or an empty text. */
export function lateNote(invoice, today) {
  if (invoiceStatus(invoice, today) !== 'overdue') return '';
  const days = daysBetween(invoice.dueOn, today);
  return days > NOTE_LIMIT ? `${NOTE_LIMIT}d+ overdue` : `${days}d overdue`;
}

/** Returns the filter bar. The chip of the current filter is selected. */
function renderFilters(current) {
  const chips = FILTERS.map(({ id, label }) => chip({ label, href: filterHref(id), selected: id === current }));
  return `<div class="invoice-list__filters" data-region="invoice-filters">${chips.join('')}</div>`;
}

/** Returns one row of the table. */
function renderRow(invoice, today) {
  const status = invoiceStatus(invoice, today);
  const note = lateNote(invoice, today);
  const noteHtml = note === '' ? '' : ` <span class="invoice-list__note">${note}</span>`;
  const { label, tone } = STATUS[status];
  return (
    `<tr class="${classNames('invoice-list__row', status === 'overdue' && 'invoice-list__row--overdue')}" data-invoice-id="${invoice.id}" data-status="${status}" tabindex="0">` +
    `<td data-col="number"><a href="${invoiceHref(invoice.id)}">${invoice.number}</a></td>` +
    `<td data-col="customer">${invoice.customer}</td>` +
    `<td data-col="due" class="invoice-list__due">${formatDay(invoice.dueOn)}${noteHtml}</td>` +
    `<td data-col="status">${badge({ tone, label })}</td>` +
    `<td data-col="amount" class="invoice-list__amount">${formatMoney(invoice.totalMinor, invoice.currency)}</td>` +
    '</tr>'
  );
}

/** Returns the table of the rows. */
function renderTable(rows, today) {
  return [
    '<table class="invoice-list__table">',
    '<thead><tr>',
    '<th data-col="number">Invoice</th>',
    '<th data-col="customer">Customer</th>',
    '<th data-col="due">Due</th>',
    '<th data-col="status">Status</th>',
    '<th data-col="amount" class="invoice-list__amount">Amount</th>',
    '</tr></thead>',
    `<tbody>${rows.map((invoice) => renderRow(invoice, today)).join('')}</tbody>`,
    '</table>',
  ].join('');
}

/** Returns the HTML of the invoice list: the filter chips, and the table or the empty state. */
export function renderInvoiceList(invoices, options = {}) {
  const { today, filter: requested = 'all' } = options;
  const filter = FILTERS.some(({ id }) => id === requested) ? requested : 'all';
  const rows = sortInvoices(invoices.filter((invoice) => matchesFilter(invoice, filter, today)));
  const body =
    rows.length === 0
      ? `<div class="invoice-list__empty" data-state="empty">${emptyState({ title: 'No invoices', body: 'No invoice has this status.' })}</div>`
      : renderTable(rows, today);
  return `<div class="invoice-list" data-region="invoices">${renderFilters(filter)}${body}</div>`;
}
