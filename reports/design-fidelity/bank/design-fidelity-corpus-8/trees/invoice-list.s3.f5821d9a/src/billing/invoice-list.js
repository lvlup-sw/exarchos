/** The invoice list of the billing area. It shows the filter chips, and the table or the empty state. */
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
const STATUSES = {
  draft: { label: 'Draft', tone: 'neutral' },
  open: { label: 'Open', tone: 'info' },
  overdue: { label: 'Overdue', tone: 'danger' },
  paid: { label: 'Paid', tone: 'success' },
};

/** The count of days after which the late note stops counting. */
const LATE_CAP = 90;

/** Returns the status that the list shows for an invoice on one day. */
export function invoiceStatus(invoice, today) {
  if (invoice.status === 'open' && daysBetween(invoice.dueOn, today) > 0) return 'overdue';
  return invoice.status;
}

/** Returns a known filter. A missing or unknown filter gives `all`. */
function normalizeFilter(filter) {
  return FILTERS.some((entry) => entry.id === filter) ? filter : 'all';
}

/** Tells if the list shows an invoice under a filter on one day. A void invoice shows under no filter. */
export function matchesFilter(invoice, filter, today) {
  const status = invoiceStatus(invoice, today);
  if (status === 'void') return false;
  const known = normalizeFilter(filter);
  return known === 'all' || known === status;
}

/** Returns the digits of an invoice number as a whole number. */
function numberPart(number) {
  return Number.parseInt(String(number).replace(/\D+/g, ''), 10) || 0;
}

/** Returns a new list of the invoices in the order of the list. */
export function sortInvoices(invoices) {
  return [...invoices].sort((left, right) => {
    if (left.dueOn !== right.dueOn) return left.dueOn < right.dueOn ? -1 : 1;
    const byNumber = numberPart(left.number) - numberPart(right.number);
    if (byNumber !== 0) return byNumber;
    return left.number === right.number ? 0 : left.number < right.number ? -1 : 1;
  });
}

/** Returns the late note of an invoice on one day, or an empty text. */
export function lateNote(invoice, today) {
  if (invoiceStatus(invoice, today) !== 'overdue') return '';
  const days = daysBetween(invoice.dueOn, today);
  return days > LATE_CAP ? `${LATE_CAP}d+ overdue` : `${days}d overdue`;
}

/** Returns the HTML of the filter bar. */
function renderFilters(current) {
  const chips = FILTERS.map((entry) => chip({ label: entry.label, href: filterHref(entry.id), selected: entry.id === current }));
  return `<nav class="invoice-list__filters" data-region="invoice-filters" aria-label="Invoice status">${chips.join('')}</nav>`;
}

/** Returns the HTML of one row. */
function renderRow(invoice, today) {
  const status = invoiceStatus(invoice, today);
  const note = lateNote(invoice, today);
  const noteHtml = note === '' ? '' : ` <span class="invoice-list__note">${escapeHtml(note)}</span>`;
  const shown = STATUSES[status];
  return [
    `<tr class="invoice-list__row" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${status}">`,
    `<td data-col="number"><a href="${escapeHtml(invoiceHref(invoice.id))}">${escapeHtml(invoice.number)}</a></td>`,
    `<td data-col="customer">${escapeHtml(invoice.customer)}</td>`,
    `<td data-col="due">${escapeHtml(formatDay(invoice.dueOn))}${noteHtml}</td>`,
    `<td data-col="status">${badge({ tone: shown.tone, label: shown.label })}</td>`,
    `<td data-col="amount">${escapeHtml(formatMoney(invoice.totalMinor, invoice.currency))}</td>`,
    '</tr>',
  ].join('');
}

/** Returns the HTML of the table of rows. */
function renderTable(invoices, today) {
  return joinLines([
    '<table class="invoice-list__table">',
    '<thead><tr>',
    '<th data-col="number">Invoice</th>',
    '<th data-col="customer">Customer</th>',
    '<th data-col="due">Due</th>',
    '<th data-col="status">Status</th>',
    '<th data-col="amount">Amount</th>',
    '</tr></thead>',
    '<tbody>',
    ...invoices.map((invoice) => renderRow(invoice, today)),
    '</tbody>',
    '</table>',
  ]);
}

/** Returns the HTML of the invoice list: the filter chips, and the table or the empty state. */
export function renderInvoiceList(invoices, options = {}) {
  const { today } = options;
  const filter = normalizeFilter(options.filter);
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
