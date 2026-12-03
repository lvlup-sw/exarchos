/** The invoice list of the billing area: status filters, sorted rows and the empty state. */
import { daysBetween, formatDay } from '#dates';
import { badge, chip, emptyState, escapeHtml } from '#kit';
import { formatMoney } from '#money';

import { filterHref, invoiceHref } from '../app/routes.js';
import { joinLines } from '../lib/html.js';

/** The filters of the list, in the order of the chips. */
const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'draft', label: 'Draft' },
  { key: 'open', label: 'Open' },
  { key: 'overdue', label: 'Overdue' },
  { key: 'paid', label: 'Paid' },
];

/** The badge of each status. */
const BADGES = {
  draft: { tone: 'neutral', label: 'Draft' },
  open: { tone: 'info', label: 'Open' },
  overdue: { tone: 'danger', label: 'Overdue' },
  paid: { tone: 'success', label: 'Paid' },
  void: { tone: 'neutral', label: 'Void' },
};

/** Returns the status that the list shows for an invoice on one day. Due today stays open. */
export function invoiceStatus(invoice, today) {
  if (invoice.status === 'open' && invoice.dueOn < today) return 'overdue';
  return invoice.status;
}

/** Returns a known filter key. A missing or unknown filter gives `all`. */
function filterKey(filter) {
  return FILTERS.some((entry) => entry.key === filter) ? filter : 'all';
}

/** Tells if the list shows an invoice under a filter on one day. A void invoice shows under no filter. */
export function matchesFilter(invoice, filter, today) {
  const status = invoiceStatus(invoice, today);
  if (status === 'void') return false;
  const key = filterKey(filter);
  return key === 'all' || key === status;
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
  return days > 90 ? '90d+ overdue' : `${days}d overdue`;
}

/** Returns the HTML of the filter chips. */
function renderFilters(selected) {
  const chips = FILTERS.map((entry) => chip({ label: entry.label, href: filterHref(entry.key), selected: entry.key === selected }));
  return `<nav class="invoice-filters" data-region="invoice-filters" aria-label="Invoice filters">${chips.join('')}</nav>`;
}

/** Returns the HTML of one row. */
function renderRow(invoice, today) {
  const status = invoiceStatus(invoice, today);
  const note = lateNote(invoice, today);
  const noteHtml = note === '' ? '' : `<span class="invoice-list__note">${escapeHtml(note)}</span>`;
  return [
    `<tr data-invoice-id="${escapeHtml(invoice.id)}" data-status="${status}">`,
    `<td data-col="number"><a class="invoice-list__number" href="${escapeHtml(invoiceHref(invoice.id))}">${escapeHtml(invoice.number)}</a></td>`,
    `<td data-col="customer">${escapeHtml(invoice.customer)}</td>`,
    `<td data-col="due" class="invoice-list__due">${escapeHtml(formatDay(invoice.dueOn))}${noteHtml}</td>`,
    `<td data-col="status">${badge(BADGES[status])}</td>`,
    `<td data-col="amount">${escapeHtml(formatMoney(invoice.totalMinor, invoice.currency))}</td>`,
    '</tr>',
  ].join('');
}

/** Returns the HTML of the table. */
function renderTable(invoices, today) {
  return [
    '<table class="invoice-list__table">',
    '<thead><tr>',
    '<th data-col="number">Invoice</th>',
    '<th data-col="customer">Customer</th>',
    '<th data-col="due">Due</th>',
    '<th data-col="status">Status</th>',
    '<th data-col="amount">Amount</th>',
    '</tr></thead>',
    `<tbody>${invoices.map((invoice) => renderRow(invoice, today)).join('')}</tbody>`,
    '</table>',
  ].join('');
}

/** Returns the HTML of the invoice list: the filter chips, and the table or the empty state. */
export function renderInvoiceList(invoices, options = {}) {
  const { today } = options;
  const filter = filterKey(options.filter);
  const shown = sortInvoices(invoices.filter((invoice) => matchesFilter(invoice, filter, today)));
  const body = shown.length === 0
    ? `<div class="invoice-list__empty" data-state="empty">${emptyState({ title: 'No invoices', body: 'No invoice has this status.' })}</div>`
    : renderTable(shown, today);
  return joinLines([
    '<div class="invoice-list" data-region="invoices">',
    renderFilters(filter),
    body,
    '</div>',
  ]);
}
