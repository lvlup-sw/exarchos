/** The invoice list of the billing area: the status rules, the order, the filter chips and the table. */
import { daysBetween, formatDay } from '#dates';
import { badge, chip, emptyState, escapeHtml } from '#kit';
import { formatMoney } from '#money';

import { filterHref, invoiceHref } from '../app/routes.js';
import { classNames, joinLines } from '../lib/html.js';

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
};

/** The count of days from which the late note stops counting. */
const NOTE_CAP_DAYS = 90;

/** Returns the filter name, or `all` for a missing or unknown filter. */
function normalizeFilter(filter) {
  return FILTERS.some(([name]) => name === filter) ? filter : 'all';
}

/** The largest count of days left for which an open invoice shows the due soon note. */
const SOON_DAYS = 3;

/** Returns the signed distance in days from the due date to the day shown, or null when the invoice is not open. */
function distance(invoice, today) {
  return invoice.status === 'open' ? daysBetween(invoice.dueOn, today) : null;
}

/** Returns the count of days that an open invoice is late on one day. */
function daysLate(invoice, today) {
  const days = distance(invoice, today);
  return days === null ? 0 : Math.max(days, 0);
}

/** Returns the count of days left of an open invoice that is not late, or null. */
function daysLeft(invoice, today) {
  const days = distance(invoice, today);
  return days === null || days > 0 ? null : -days;
}

/** Returns the status that the list shows for an invoice on one day. */
export function invoiceStatus(invoice, today) {
  return daysLate(invoice, today) > 0 ? 'overdue' : invoice.status;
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
  return [...invoices].sort(
    (left, right) =>
      left.dueOn.localeCompare(right.dueOn) || left.number.localeCompare(right.number, 'en', { numeric: true }),
  );
}

/** Returns the late note of an invoice on one day, or an empty text. */
export function lateNote(invoice, today) {
  if (invoiceStatus(invoice, today) !== 'overdue') return '';
  const days = daysLate(invoice, today);
  return days > NOTE_CAP_DAYS ? `${NOTE_CAP_DAYS}d+ overdue` : `${days}d overdue`;
}

/** Returns the due soon note of an open invoice that falls due within three days, or an empty text. */
export function soonNote(invoice, today) {
  const left = daysLeft(invoice, today);
  return left !== null && left <= SOON_DAYS ? `due in ${left}d` : '';
}

/** Returns the filter bar. */
function renderFilters(selected) {
  const chips = FILTERS.map(([name, label]) => chip({ label, href: filterHref(name), selected: name === selected }));
  return `<nav class="invoice-list__filters" data-region="invoice-filters" aria-label="Invoice status">${chips.join('')}</nav>`;
}

/** Returns one row of the table. */
function renderRow(invoice, today) {
  const status = invoiceStatus(invoice, today);
  const view = STATUS_VIEW[status];
  const note = lateNote(invoice, today) || soonNote(invoice, today);
  const noteHtml = note === '' ? '' : ` <span class="invoice-list__note">${escapeHtml(note)}</span>`;
  return [
    `<tr class="${classNames('invoice-list__row', status === 'overdue' && 'invoice-list__row--overdue')}" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${status}">`,
    `<td data-col="number"><a href="${escapeHtml(invoiceHref(invoice.id))}">${escapeHtml(invoice.number)}</a></td>`,
    `<td data-col="customer">${escapeHtml(invoice.customer)}</td>`,
    `<td class="invoice-list__due" data-col="due">${formatDay(invoice.dueOn)}${noteHtml}</td>`,
    `<td data-col="status">${badge(view)}</td>`,
    `<td data-col="amount">${formatMoney(invoice.totalMinor, invoice.currency)}</td>`,
    '</tr>',
  ].join('');
}

/** Returns the table of the rows. */
function renderTable(invoices, today) {
  return [
    '<table class="invoice-list__table">',
    '<thead><tr><th data-col="number">Invoice</th><th data-col="customer">Customer</th><th data-col="due">Due</th><th data-col="status">Status</th><th data-col="amount">Amount</th></tr></thead>',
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
      ? `<div data-state="empty">${emptyState({ title: 'No invoices', body: 'No invoice has this status.' })}</div>`
      : renderTable(shown, today);
  return joinLines(['<div class="invoice-list" data-region="invoices">', renderFilters(filter), body, '</div>']);
}
