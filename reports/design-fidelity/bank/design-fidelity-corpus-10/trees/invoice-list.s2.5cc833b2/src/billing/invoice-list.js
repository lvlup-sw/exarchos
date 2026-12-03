/** The invoice list of the billing area: status rules, filters, order and HTML. */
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
const STATUS_VIEW = {
  draft: { label: 'Draft', tone: 'neutral' },
  open: { label: 'Open', tone: 'info' },
  overdue: { label: 'Overdue', tone: 'danger' },
  paid: { label: 'Paid', tone: 'success' },
};

/** The count of days above which the late note stops counting. */
const LATE_NOTE_CAP = 90;

/** Returns a known filter id. A missing or unknown filter gives `all`. */
function normalizeFilter(filter) {
  return FILTERS.some((entry) => entry.id === filter) ? filter : 'all';
}

/** Returns the status that the list shows for an invoice on one day. An open invoice is overdue from the day after its due day. */
export function invoiceStatus(invoice, today) {
  if (invoice.status === 'open' && daysBetween(invoice.dueOn, today) > 0) return 'overdue';
  return invoice.status;
}

/** Tells if the list shows an invoice under a filter on one day. A void invoice shows under no filter. */
export function matchesFilter(invoice, filter, today) {
  const status = invoiceStatus(invoice, today);
  if (status === 'void' || STATUS_VIEW[status] === undefined) return false;
  const wanted = normalizeFilter(filter);
  return wanted === 'all' || wanted === status;
}

/** Returns a new list of the invoices in the order of the list: due date, then invoice number. */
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
  return days > LATE_NOTE_CAP ? `${LATE_NOTE_CAP}d+ overdue` : `${days}d overdue`;
}

/** Returns the HTML of the filter bar. */
function renderFilters(filter) {
  const chips = FILTERS.map((entry) => chip({ label: entry.label, href: filterHref(entry.id), selected: entry.id === filter }));
  return `<nav class="invoice-list__filters" data-region="invoice-filters" aria-label="Invoice status">${chips.join('')}</nav>`;
}

/** Returns the HTML of one row. */
function renderRow(invoice, today) {
  const status = invoiceStatus(invoice, today);
  const note = lateNote(invoice, today);
  const noteHtml = note === '' ? '' : ` <span class="invoice-list__note">${escapeHtml(note)}</span>`;
  const view = STATUS_VIEW[status];
  return [
    `<tr class="invoice-list__row" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${status}">`,
    `<td class="invoice-list__cell" data-col="number"><a class="invoice-list__link" href="${escapeHtml(invoiceHref(invoice.id))}">${escapeHtml(invoice.number)}</a></td>`,
    `<td class="invoice-list__cell" data-col="customer">${escapeHtml(invoice.customer)}</td>`,
    `<td class="invoice-list__cell invoice-list__due" data-col="due">${escapeHtml(formatDay(invoice.dueOn))}${noteHtml}</td>`,
    `<td class="invoice-list__cell" data-col="status">${badge({ tone: view.tone, label: view.label })}</td>`,
    `<td class="invoice-list__cell invoice-list__amount" data-col="amount">${escapeHtml(formatMoney(invoice.totalMinor, invoice.currency))}</td>`,
    '</tr>',
  ].join('');
}

/** Returns the HTML of the table of rows. */
function renderTable(rows, today) {
  return [
    '<table class="invoice-list__table">',
    '<thead><tr>',
    '<th class="invoice-list__head" data-col="number">Invoice</th>',
    '<th class="invoice-list__head" data-col="customer">Customer</th>',
    '<th class="invoice-list__head" data-col="due">Due</th>',
    '<th class="invoice-list__head" data-col="status">Status</th>',
    '<th class="invoice-list__head invoice-list__amount" data-col="amount">Amount</th>',
    '</tr></thead>',
    `<tbody>${rows.map((invoice) => renderRow(invoice, today)).join('')}</tbody>`,
    '</table>',
  ].join('');
}

/** Returns the empty state for a filter. */
function renderEmpty(filter) {
  const body = filter === 'all' ? 'Invoices appear here when the account has some.' : 'No invoice has this status.';
  return `<div data-state="empty">${emptyState({ title: 'No invoices', body })}</div>`;
}

/** Returns the HTML of the invoice list: the filter chips, and the table or the empty state. */
export function renderInvoiceList(invoices, options = {}) {
  const { today } = options;
  const filter = normalizeFilter(options.filter);
  const rows = sortInvoices(invoices.filter((invoice) => matchesFilter(invoice, filter, today)));
  return joinLines([
    '<div class="invoice-list" data-region="invoices">',
    renderFilters(filter),
    rows.length === 0 ? renderEmpty(filter) : renderTable(rows, today),
    '</div>',
  ]);
}
