/** The invoice list of the billing area. It shows the invoices of the account under a status filter. */
import { daysBetween, formatDay } from '#dates';
import { badge, chip, emptyState, escapeHtml } from '#kit';
import { formatMoney } from '#money';

import { filterHref, invoiceHref } from '../app/routes.js';
import { joinLines } from '../lib/html.js';

/** The filters of the list, in the order of the chips, with their labels. */
const FILTERS = [
  ['all', 'All'],
  ['draft', 'Draft'],
  ['open', 'Open'],
  ['overdue', 'Overdue'],
  ['paid', 'Paid'],
];

/** The label and the badge tone of each status that a row shows. */
const STATUS_VIEW = {
  draft: { label: 'Draft', tone: 'neutral' },
  open: { label: 'Open', tone: 'info' },
  overdue: { label: 'Overdue', tone: 'danger' },
  paid: { label: 'Paid', tone: 'success' },
  void: { label: 'Void', tone: 'neutral' },
};

/** The count of days after which the late note stops counting. */
const NOTE_LIMIT = 90;

/** Returns the status that the list shows for an invoice on one day. An open invoice is overdue after its due day. */
export function invoiceStatus(invoice, today) {
  if (invoice.status === 'open' && daysBetween(invoice.dueOn, today) > 0) return 'overdue';
  return invoice.status;
}

/** Returns the filter that the list uses. An unknown filter gives `all`. */
function knownFilter(filter) {
  return FILTERS.some(([name]) => name === filter) ? filter : 'all';
}

/** Tells if the list shows an invoice under a filter on one day. A void invoice shows under no filter. */
export function matchesFilter(invoice, filter, today) {
  const status = invoiceStatus(invoice, today);
  if (status === 'void') return false;
  const name = knownFilter(filter);
  return name === 'all' || name === status;
}

/** Returns a new list of the invoices in the order of the list. */
export function sortInvoices(invoices) {
  return [...invoices].sort((left, right) => {
    if (left.dueOn !== right.dueOn) return left.dueOn < right.dueOn ? -1 : 1;
    return left.number.localeCompare(right.number, 'en', { numeric: true });
  });
}

/** Returns the late note of an invoice on one day, or an empty text. */
export function lateNote(invoice, today) {
  if (invoiceStatus(invoice, today) !== 'overdue') return '';
  const days = daysBetween(invoice.dueOn, today);
  return days > NOTE_LIMIT ? `${NOTE_LIMIT}d+ overdue` : `${days}d overdue`;
}

/** Returns the HTML of the filter bar. */
function renderFilters(selected) {
  const chips = FILTERS.map(([name, label]) => chip({ label, href: filterHref(name), selected: name === selected }));
  return `<nav class="invoice-filters" data-region="invoice-filters" aria-label="Invoice filters">${chips.join('')}</nav>`;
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
    `<td class="invoice-list__due" data-col="due">${escapeHtml(formatDay(invoice.dueOn))}${noteHtml}</td>`,
    `<td data-col="status">${badge({ tone: view.tone, label: view.label })}</td>`,
    `<td class="invoice-list__amount" data-col="amount">${escapeHtml(formatMoney(invoice.totalMinor, invoice.currency))}</td>`,
    '</tr>',
  ].join('');
}

/** Returns the HTML of the table of the rows. */
function renderTable(rows) {
  return [
    '<table id="statement-table" class="invoice-list__table">',
    '<thead><tr>',
    '<th data-col="number">Invoice</th>',
    '<th data-col="customer">Customer</th>',
    '<th data-col="due">Due</th>',
    '<th data-col="status">Status</th>',
    '<th class="invoice-list__amount" data-col="amount">Amount</th>',
    '</tr></thead>',
    `<tbody>${rows.join('')}</tbody>`,
    '</table>',
  ].join('');
}

/** Returns the HTML of the invoice list: the filter chips, and the table or the empty state. */
export function renderInvoiceList(invoices, options = {}) {
  const { today } = options;
  const filter = knownFilter(options.filter);
  const shown = sortInvoices(invoices.filter((invoice) => matchesFilter(invoice, filter, today)));
  const body =
    shown.length === 0
      ? `<div class="invoice-list__empty" data-state="empty">${emptyState({ title: 'No invoices', body: 'No invoice has this status.' })}</div>`
      : renderTable(shown.map((invoice) => renderRow(invoice, today)));
  return joinLines(['<div class="invoice-list" data-region="invoices">', renderFilters(filter), body, '</div>']);
}
