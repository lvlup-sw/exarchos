/** The invoice list of the billing area. It shows the status filters, the rows and the empty state. */
import { daysBetween, formatDay } from '#dates';
import { badge, chip, emptyState, escapeHtml } from '#kit';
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

/** The label and the badge tone of each status that the list shows. */
const STATUS_LOOK = {
  draft: { label: 'Draft', tone: 'neutral' },
  open: { label: 'Open', tone: 'info' },
  overdue: { label: 'Overdue', tone: 'danger' },
  paid: { label: 'Paid', tone: 'success' },
};

/** The count of days from which the late note reads as a lower bound. */
const LATE_NOTE_LIMIT = 90;

/** Returns the status that the list shows for an invoice on one day. */
export function invoiceStatus(invoice, today) {
  if (invoice.status === 'open' && invoice.dueOn < today) return 'overdue';
  return invoice.status;
}

/** Returns a known filter value. A missing or unknown value gives `all`. */
function knownFilter(filter) {
  return FILTERS.some((entry) => entry.value === filter) ? filter : 'all';
}

/** Tells if the list shows an invoice under a filter on one day. A void invoice shows under no filter. */
export function matchesFilter(invoice, filter, today) {
  const status = invoiceStatus(invoice, today);
  if (status === 'void') return false;
  const wanted = knownFilter(filter);
  return wanted === 'all' || wanted === status;
}

/** Returns a new list of the invoices in the order of the list: by due date, then by invoice number. */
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
  const days = Math.max(1, daysBetween(invoice.dueOn, today));
  return days > LATE_NOTE_LIMIT ? `${LATE_NOTE_LIMIT}d+ overdue` : `${days}d overdue`;
}

/** Returns the HTML of the filter chips. */
function renderFilters(current) {
  const chips = FILTERS.map((entry) => chip({ label: entry.label, href: filterHref(entry.value), selected: entry.value === current }));
  return `<nav class="invoice-filters" data-region="invoice-filters" aria-label="Invoice filters">${chips.join('')}</nav>`;
}

/** Returns the HTML of one row. */
function renderRow(invoice, today) {
  const status = invoiceStatus(invoice, today);
  const look = STATUS_LOOK[status];
  const note = lateNote(invoice, today);
  const noteHtml = note === '' ? '' : ` <span class="invoice-list__note">${escapeHtml(note)}</span>`;
  return [
    `<tr data-invoice-id="${escapeHtml(invoice.id)}" data-status="${status}">`,
    `<td data-col="number"><a href="${escapeHtml(invoiceHref(invoice.id))}">${escapeHtml(invoice.number)}</a></td>`,
    `<td data-col="customer">${escapeHtml(invoice.customer)}</td>`,
    `<td data-col="due">${formatDay(invoice.dueOn)}${noteHtml}</td>`,
    `<td data-col="status">${badge({ tone: look.tone, label: look.label })}</td>`,
    `<td data-col="amount">${escapeHtml(formatMoney(invoice.totalMinor, invoice.currency))}</td>`,
    '</tr>',
  ].join('');
}

/** Returns the HTML of the table of the rows. */
function renderTable(rows, today) {
  return [
    '<table class="invoice-list__table">',
    '<thead><tr>',
    '<th data-col="number">Invoice</th>',
    '<th data-col="customer">Customer</th>',
    '<th data-col="due">Due</th>',
    '<th data-col="status">Status</th>',
    '<th data-col="amount">Amount</th>',
    '</tr></thead>',
    `<tbody>${rows.map((invoice) => renderRow(invoice, today)).join('')}</tbody>`,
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
  return joinLines(['<div class="invoice-list" data-region="invoices">', renderFilters(current), body, '</div>']);
}
