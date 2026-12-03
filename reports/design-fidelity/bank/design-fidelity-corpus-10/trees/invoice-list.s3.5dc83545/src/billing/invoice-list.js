/** The invoice list of the billing area: status rules, order, late note and HTML. */
import { daysBetween, formatDay } from '#dates';
import { badge, chip, emptyState } from '#kit';
import { formatMoney } from '#money';

import { filterHref, invoiceHref } from '../app/routes.js';
import { joinLines } from '../lib/html.js';

/** The filters of the list, in the order of the chips. */
const FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'draft', label: 'Draft' },
  { value: 'open', label: 'Open' },
  { value: 'overdue', label: 'Overdue' },
  { value: 'paid', label: 'Paid' },
];

/** The label and the badge tone of each status. */
const STATUS_VIEW = {
  draft: { label: 'Draft', tone: 'neutral' },
  open: { label: 'Open', tone: 'info' },
  overdue: { label: 'Overdue', tone: 'danger' },
  paid: { label: 'Paid', tone: 'success' },
};

/** The count of days after which the late note adds a plus sign. */
const LATE_NOTE_CAP = 90;

/** Returns the status that the list shows for an invoice on one day. An invoice due today is still open. */
export function invoiceStatus(invoice, today) {
  if (invoice.status === 'open' && daysBetween(invoice.dueOn, today) > 0) return 'overdue';
  return invoice.status;
}

/** Returns a known filter value. A missing or unknown value gives `all`. */
function normalizeFilter(filter) {
  return FILTERS.some((entry) => entry.value === filter) ? filter : 'all';
}

/** Tells if the list shows an invoice under a filter on one day. A void invoice shows under no filter. */
export function matchesFilter(invoice, filter, today) {
  const status = invoiceStatus(invoice, today);
  if (status === 'void') return false;
  const wanted = normalizeFilter(filter);
  return wanted === 'all' || wanted === status;
}

/** Returns a new list of the invoices: earliest due date first, then ascending invoice number. */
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
  return days > LATE_NOTE_CAP ? `${LATE_NOTE_CAP}d+ overdue` : `${days}d overdue`;
}

/** Returns the HTML of the filter chips. */
function renderFilters(current) {
  const chips = FILTERS.map((entry) => chip({ label: entry.label, href: filterHref(entry.value), selected: entry.value === current }));
  return `<nav class="invoice-filters" data-region="invoice-filters" aria-label="Invoice status">${chips.join('')}</nav>`;
}

/** Returns the HTML of one row. */
function renderRow(invoice, today) {
  const status = invoiceStatus(invoice, today);
  const view = STATUS_VIEW[status];
  const note = lateNote(invoice, today);
  const noteHtml = note === '' ? '' : `<span class="invoice-list__note">${note}</span>`;
  return [
    `<tr class="invoice-list__row" data-invoice-id="${invoice.id}" data-status="${status}">`,
    `<td data-col="number"><a class="invoice-list__link" href="${invoiceHref(invoice.id)}">${invoice.number}</a></td>`,
    `<td data-col="customer">${invoice.customer}</td>`,
    `<td class="invoice-list__due" data-col="due">${formatDay(invoice.dueOn)}${noteHtml}</td>`,
    `<td data-col="status">${badge({ tone: view.tone, label: view.label })}</td>`,
    `<td class="invoice-list__amount" data-col="amount">${formatMoney(invoice.totalMinor, invoice.currency)}</td>`,
    '</tr>',
  ].join('');
}

/** Returns the HTML of the table. */
function renderTable(rows, today) {
  return [
    '<table class="invoice-list__table">',
    '<thead><tr>',
    '<th data-col="number">Invoice</th><th data-col="customer">Customer</th><th data-col="due">Due</th>',
    '<th data-col="status">Status</th><th class="invoice-list__amount" data-col="amount">Amount</th>',
    '</tr></thead>',
    `<tbody>${rows.map((invoice) => renderRow(invoice, today)).join('')}</tbody>`,
    '</table>',
  ].join('');
}

/** Returns the HTML of the empty state. The text depends on the filter. */
function renderEmpty(filter) {
  const body = filter === 'all' ? 'There is no invoice yet.' : 'No invoice has this status.';
  return `<div class="invoice-list__empty" data-state="empty">${emptyState({ title: 'No invoices', body })}</div>`;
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
