/** The invoice list of the billing area: status rules, order, late notes and the HTML. */
import { daysBetween, formatDay } from '#dates';
import { badge, chip, emptyState, escapeHtml } from '#kit';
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

/** The label and the tone of the badge of each status. */
const BADGES = {
  draft: { label: 'Draft', tone: 'neutral' },
  open: { label: 'Open', tone: 'info' },
  overdue: { label: 'Overdue', tone: 'danger' },
  paid: { label: 'Paid', tone: 'success' },
};

/** The count of days above which the late note stops counting. */
const LATE_NOTE_CAP = 90;

/** Returns the status that the list shows for an invoice on one day. */
export function invoiceStatus(invoice, today) {
  if (invoice.status === 'open' && invoice.dueOn < today) return 'overdue';
  return invoice.status;
}

/** Returns a known filter, or `all` for a missing or unknown one. */
function normalizeFilter(filter) {
  return FILTERS.some((entry) => entry.id === filter) ? filter : 'all';
}

/** Tells if the list shows an invoice under a filter on one day. */
export function matchesFilter(invoice, filter, today) {
  const status = invoiceStatus(invoice, today);
  if (status === 'void') return false;
  const name = normalizeFilter(filter);
  if (name === 'all') return true;
  if (name === 'open') return status === 'open' || status === 'overdue';
  return status === name;
}

/** Returns a new list of the invoices in the order of the list. */
export function sortInvoices(invoices) {
  return [...invoices].sort((left, right) => {
    if (left.dueOn !== right.dueOn) return left.dueOn < right.dueOn ? -1 : 1;
    return String(left.number).localeCompare(String(right.number), 'en', { numeric: true });
  });
}

/** Returns the late note of an invoice on one day, or an empty text. */
export function lateNote(invoice, today) {
  if (invoiceStatus(invoice, today) !== 'overdue') return '';
  const days = daysBetween(invoice.dueOn, today);
  return days > LATE_NOTE_CAP ? `${LATE_NOTE_CAP}d+ overdue` : `${days}d overdue`;
}

/** Returns the HTML of the filter bar. */
function renderFilters(selected) {
  const chips = FILTERS.map((entry) => chip({ label: entry.label, href: filterHref(entry.id), selected: entry.id === selected }));
  return `<div class="invoice-filters" data-region="invoice-filters">${chips.join('')}</div>`;
}

/** Returns the HTML of one row of the list. */
function renderRow(invoice, today) {
  const status = invoiceStatus(invoice, today);
  const note = lateNote(invoice, today);
  const noteHtml = note === '' ? '' : ` <span class="invoice-list__note">${escapeHtml(note)}</span>`;
  return [
    `<tr class="${classNames('invoice-list__row', status === 'overdue' && 'invoice-list__row--overdue')}" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${status}">`,
    `<td data-col="number"><a class="invoice-list__link" href="${escapeHtml(invoiceHref(invoice.id))}">${escapeHtml(invoice.number)}</a></td>`,
    `<td data-col="customer">${escapeHtml(invoice.customer)}</td>`,
    `<td class="invoice-list__due" data-col="due">${formatDay(invoice.dueOn)}${noteHtml}</td>`,
    `<td data-col="status">${badge(BADGES[status])}</td>`,
    `<td class="invoice-list__amount" data-col="amount">${formatMoney(invoice.totalMinor, invoice.currency)}</td>`,
    '</tr>',
  ].join('');
}

/** Returns the HTML of the table of the list. */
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
  const { today } = options;
  const filter = normalizeFilter(options.filter);
  const shown = sortInvoices(invoices.filter((invoice) => matchesFilter(invoice, filter, today)));
  const body =
    shown.length === 0
      ? `<div class="invoice-list__empty" data-state="empty">${emptyState({ title: 'No invoices', body: 'No invoice has this status.' })}</div>`
      : renderTable(shown, today);
  return `<div class="invoice-list" data-region="invoices">${renderFilters(filter)}${body}</div>`;
}
