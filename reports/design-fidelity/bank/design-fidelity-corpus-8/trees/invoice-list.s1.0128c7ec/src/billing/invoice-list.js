/** The invoice list of the billing area. It shows the status filters and one row for each invoice. */
import { daysBetween, formatDay, todayIso } from '#dates';
import { badge, chip, emptyState, escapeHtml } from '#kit';
import { formatMoney } from '#money';

import { filterHref, INVOICE_FILTERS, invoiceHref } from '../app/routes.js';
import { joinLines } from '../lib/html.js';

/** The label of each filter chip. */
const FILTER_LABELS = { all: 'All', draft: 'Draft', open: 'Open', overdue: 'Overdue', paid: 'Paid' };

/** The label and the tone of the badge of each status. */
const BADGES = {
  draft: { label: 'Draft', tone: 'neutral' },
  open: { label: 'Open', tone: 'info' },
  overdue: { label: 'Overdue', tone: 'danger' },
  paid: { label: 'Paid', tone: 'success' },
  void: { label: 'Void', tone: 'neutral' },
};

/** The count of days after which the late note stops counting. */
const LATE_NOTE_CAP = 90;

/** Returns the status that the list shows for an invoice on one day. An open invoice is overdue from the day after its due day. */
export function invoiceStatus(invoice, today) {
  if (invoice.status === 'open' && invoice.dueOn < today) return 'overdue';
  return invoice.status;
}

/** Returns a known filter, and `all` for a missing or unknown one. */
function normalizeFilter(filter) {
  return INVOICE_FILTERS.includes(filter) ? filter : 'all';
}

/** Tells if the list shows an invoice under a filter on one day. A void invoice shows under no filter. */
export function matchesFilter(invoice, filter, today) {
  const status = invoiceStatus(invoice, today);
  if (status === 'void') return false;
  const known = normalizeFilter(filter);
  return known === 'all' || known === status;
}

/** Returns a new list of the invoices in the order of the list: the invoice number, lowest first. */
export function sortInvoices(invoices) {
  const numeric = (invoice) => Number.parseInt(String(invoice.number).replace(/\D+/g, ''), 10);
  return [...invoices].sort((left, right) => {
    const difference = numeric(left) - numeric(right);
    if (difference !== 0 && !Number.isNaN(difference)) return difference;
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
function renderFilters(selected) {
  const chips = INVOICE_FILTERS.map((filter) => chip({ label: FILTER_LABELS[filter], href: filterHref(filter), selected: filter === selected }));
  return `<nav class="invoice-filters" data-region="invoice-filters" aria-label="Invoice status">${chips.join('')}</nav>`;
}

/** Returns the HTML of one row. */
function renderRow(invoice, today) {
  const status = invoiceStatus(invoice, today);
  const note = lateNote(invoice, today);
  const noteHtml = note === '' ? '' : ` <span class="invoice-list__note">${escapeHtml(note)}</span>`;
  return [
    `<tr class="invoice-list__row" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${status}">`,
    `<td data-col="number"><a href="${escapeHtml(invoiceHref(invoice.id))}">${escapeHtml(invoice.number)}</a></td>`,
    `<td data-col="customer">${escapeHtml(invoice.customer)}</td>`,
    `<td class="invoice-list__due" data-col="due">${escapeHtml(formatDay(invoice.dueOn))}${noteHtml}</td>`,
    `<td data-col="status">${badge(BADGES[status])}</td>`,
    `<td data-col="amount">${escapeHtml(formatMoney(invoice.totalMinor, invoice.currency))}</td>`,
    '</tr>',
  ].join('');
}

/** Returns the HTML of the table of the rows. */
function renderTable(invoices, today) {
  return [
    '<table class="invoice-list__table">',
    '<thead><tr>',
    '<th data-col="number">Invoice</th><th data-col="customer">Customer</th><th data-col="due">Due</th>',
    '<th data-col="status">Status</th><th data-col="amount">Amount</th>',
    '</tr></thead>',
    `<tbody>${invoices.map((invoice) => renderRow(invoice, today)).join('')}</tbody>`,
    '</table>',
  ].join('');
}

/** Returns the HTML of the invoice list: the filter chips, and the table or the empty state. */
export function renderInvoiceList(invoices, options = {}) {
  const { today = todayIso() } = options;
  const filter = normalizeFilter(options.filter);
  const shown = sortInvoices(invoices.filter((invoice) => matchesFilter(invoice, filter, today)));
  const body =
    shown.length === 0
      ? `<div class="invoice-list__empty" data-state="empty">${emptyState({ title: 'No invoices', body: 'No invoice has this status.' })}</div>`
      : renderTable(shown, today);
  return joinLines(['<div class="invoice-list" data-region="invoices">', renderFilters(filter), body, '</div>']);
}
