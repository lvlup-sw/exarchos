/** The invoice list of the billing area: the filter chips, and the table of invoices or the empty state. */
import { daysBetween, formatDay } from '#dates';
import { badge, chip, emptyState, escapeHtml } from '#kit';
import { formatMoney } from '#money';

import { filterHref, invoiceHref } from '../app/routes.js';
import { classNames } from '../lib/html.js';

/** The filters of the list, in the order of the chips, with the label of each chip. */
const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'draft', label: 'Draft' },
  { id: 'open', label: 'Open' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'paid', label: 'Paid' },
];

/** The tone and the label of the badge of each status that a row shows. */
const BADGES = {
  draft: { tone: 'neutral', label: 'Draft' },
  open: { tone: 'info', label: 'Open' },
  overdue: { tone: 'danger', label: 'Overdue' },
  paid: { tone: 'success', label: 'Paid' },
};

/** The count of days after which the late note stops at one text. */
const LATE_CAP_DAYS = 90;

/** Returns a known filter. A missing or unknown filter gives `all`. */
function knownFilter(filter) {
  return FILTERS.some((entry) => entry.id === filter) ? filter : 'all';
}

/** Returns the count of days that an invoice is late on one day. The due day itself counts as zero. */
function daysLate(invoice, today) {
  return daysBetween(invoice.dueOn, today);
}

/** Returns the status that the list shows for an invoice on one day. An open invoice is overdue from the day after its due day. */
export function invoiceStatus(invoice, today) {
  if (invoice.status === 'open' && daysLate(invoice, today) > 0) return 'overdue';
  return invoice.status;
}

/** Tells if the list shows an invoice under a filter on one day. The Open filter also shows the overdue invoices. No filter shows a void invoice. */
export function matchesFilter(invoice, filter, today) {
  const status = invoiceStatus(invoice, today);
  if (!(status in BADGES)) return false;
  switch (knownFilter(filter)) {
    case 'all':
      return true;
    case 'open':
      return status === 'open' || status === 'overdue';
    default:
      return status === knownFilter(filter);
  }
}

/** Returns a new list of the invoices by due date, earliest first. Invoices with the same due date are in the order of their numbers. */
export function sortInvoices(invoices) {
  return [...invoices].sort((left, right) => left.dueOn.localeCompare(right.dueOn) || left.number.localeCompare(right.number, 'en', { numeric: true }));
}

/** Returns the late note of an invoice on one day, or an empty text. Above the cap the note reads `90d+ overdue`. */
export function lateNote(invoice, today) {
  if (invoiceStatus(invoice, today) !== 'overdue') return '';
  const days = daysLate(invoice, today);
  return days > LATE_CAP_DAYS ? `${LATE_CAP_DAYS}d+ overdue` : `${days}d overdue`;
}

/** Returns the filter bar with one chip for each filter. */
function renderFilters(current) {
  const chips = FILTERS.map((entry) => chip({ label: entry.label, href: filterHref(entry.id), selected: entry.id === current }));
  return `<nav class="invoice-list__filters" data-region="invoice-filters" aria-label="Invoice status">${chips.join('')}</nav>`;
}

/** Returns one row of the table. */
function renderRow(invoice, today) {
  const status = invoiceStatus(invoice, today);
  const note = lateNote(invoice, today);
  const due = note === '' ? formatDay(invoice.dueOn) : `${formatDay(invoice.dueOn)} <span class="invoice-list__note">${escapeHtml(note)}</span>`;
  return [
    `<tr class="${classNames('invoice-list__row', status === 'overdue' && 'invoice-list__row--overdue')}" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${status}">`,
    `<td class="invoice-list__cell" data-col="number"><a class="invoice-list__link" href="${escapeHtml(invoiceHref(invoice.id))}">${escapeHtml(invoice.number)}</a></td>`,
    `<td class="invoice-list__cell" data-col="customer">${escapeHtml(invoice.customer)}</td>`,
    `<td class="invoice-list__cell invoice-list__due" data-col="due">${due}</td>`,
    `<td class="invoice-list__cell" data-col="status">${badge(BADGES[status])}</td>`,
    `<td class="invoice-list__cell invoice-list__amount" data-col="amount">${formatMoney(invoice.totalMinor, invoice.currency)}</td>`,
    '</tr>',
  ].join('');
}

/** Returns the table of the invoices. */
function renderTable(invoices, today) {
  return [
    '<table class="invoice-list__table">',
    '<thead><tr>',
    '<th class="invoice-list__head" scope="col" data-col="number">Invoice</th>',
    '<th class="invoice-list__head" scope="col" data-col="customer">Customer</th>',
    '<th class="invoice-list__head" scope="col" data-col="due">Due</th>',
    '<th class="invoice-list__head" scope="col" data-col="status">Status</th>',
    '<th class="invoice-list__head invoice-list__amount" scope="col" data-col="amount">Amount</th>',
    '</tr></thead>',
    `<tbody>${invoices.map((invoice) => renderRow(invoice, today)).join('')}</tbody>`,
    '</table>',
  ].join('');
}

/** Returns the empty state of the list. */
function renderEmpty() {
  return `<div class="invoice-list__empty" data-state="empty">${emptyState({ title: 'No invoices', body: 'No invoice has this status.' })}</div>`;
}

/** Returns the HTML of the invoice list: the filter chips, and the table or the empty state. */
export function renderInvoiceList(invoices, options = {}) {
  const { today } = options;
  const filter = knownFilter(options.filter);
  const shown = sortInvoices(invoices.filter((invoice) => matchesFilter(invoice, filter, today)));
  return [
    '<div class="invoice-list" data-region="invoices">',
    renderFilters(filter),
    shown.length === 0 ? renderEmpty() : renderTable(shown, today),
    '</div>',
  ].join('');
}
