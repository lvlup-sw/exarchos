/** The invoice list of the billing area: status rules, filters, order and HTML. */
import { daysBetween, formatDay, todayIso } from '#dates';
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

/** The label and the badge tone of each status that the list shows. */
const STATUS = {
  draft: { label: 'Draft', tone: 'neutral' },
  open: { label: 'Open', tone: 'info' },
  overdue: { label: 'Overdue', tone: 'danger' },
  paid: { label: 'Paid', tone: 'success' },
};

/** The count of days from which the late note stops counting. */
const NOTE_CAP_DAYS = 90;

/** Returns the status that the list shows for an invoice on one day. Only an open invoice past its due day is overdue. */
export function invoiceStatus(invoice, today) {
  if (invoice.status === 'open' && daysBetween(invoice.dueOn, today) >= 1) return 'overdue';
  return invoice.status;
}

/** Returns the filter id for a value. A missing or unknown value gives `all`. */
function normalizeFilter(filter) {
  return FILTERS.some((entry) => entry.id === filter) ? filter : 'all';
}

/** Tells if the list shows an invoice under a filter on one day. A void invoice shows under no filter. */
export function matchesFilter(invoice, filter, today) {
  const status = invoiceStatus(invoice, today);
  if (status === 'void' || STATUS[status] === undefined) return false;
  const name = normalizeFilter(filter);
  if (name === 'all') return true;
  if (name === 'open') return status === 'open' || status === 'overdue';
  return status === name;
}

/** Returns a new list of the invoices by due day, and by invoice number for the same due day. */
export function sortInvoices(invoices) {
  return [...invoices].sort(
    (left, right) => left.dueOn.localeCompare(right.dueOn) || left.number.localeCompare(right.number),
  );
}

/** Returns the late note of an invoice on one day, or an empty text. */
export function lateNote(invoice, today) {
  if (invoiceStatus(invoice, today) !== 'overdue') return '';
  const days = daysBetween(invoice.dueOn, today);
  return days > NOTE_CAP_DAYS ? `${NOTE_CAP_DAYS}d+ overdue` : `${days}d overdue`;
}

/** Returns the filter bar, with the chip of the current filter selected. */
function renderFilters(current) {
  const chips = FILTERS.map((entry) => chip({ label: entry.label, href: filterHref(entry.id), selected: entry.id === current }));
  return `<nav class="invoice-filters" data-region="invoice-filters" aria-label="Invoice status">${chips.join('')}</nav>`;
}

/** Returns one row of the table. */
function renderRow(invoice, today) {
  const status = invoiceStatus(invoice, today);
  const note = lateNote(invoice, today);
  const noteHtml = note === '' ? '' : `<span class="invoice-list__note">${escapeHtml(note)}</span>`;
  const rowClass = status === 'overdue' ? ' class="invoice-list__row invoice-list__row--late"' : ' class="invoice-list__row"';
  return [
    `<tr${rowClass} data-invoice-id="${escapeHtml(invoice.id)}" data-status="${status}">`,
    `<td data-col="number"><a href="${escapeHtml(invoiceHref(invoice.id))}">${escapeHtml(invoice.number)}</a></td>`,
    `<td data-col="customer">${escapeHtml(invoice.customer)}</td>`,
    `<td class="invoice-list__due" data-col="due">${escapeHtml(formatDay(invoice.dueOn))}${noteHtml}</td>`,
    `<td data-col="status">${badge({ tone: STATUS[status].tone, label: STATUS[status].label })}</td>`,
    `<td class="invoice-list__amount" data-col="amount">${escapeHtml(formatMoney(invoice.totalMinor, invoice.currency))}</td>`,
    '</tr>',
  ].join('');
}

/** Returns the HTML of the invoice list: the filter chips, and the table or the empty state. */
export function renderInvoiceList(invoices, options = {}) {
  const { today = todayIso() } = options;
  const filter = normalizeFilter(options.filter);
  const shown = sortInvoices(invoices.filter((invoice) => matchesFilter(invoice, filter, today)));
  const body =
    shown.length === 0
      ? `<div data-state="empty">${emptyState({ title: 'No invoices', body: 'No invoice has this status.' })}</div>`
      : [
          '<table class="invoice-list__table">',
          '<thead><tr>',
          '<th data-col="number">Invoice</th><th data-col="customer">Customer</th><th data-col="due">Due</th>',
          '<th data-col="status">Status</th><th class="invoice-list__amount" data-col="amount">Amount</th>',
          '</tr></thead>',
          `<tbody>${shown.map((invoice) => renderRow(invoice, today)).join('')}</tbody>`,
          '</table>',
        ].join('');
  return joinLines(['<div class="invoice-list" data-region="invoices">', renderFilters(filter), body, '</div>']);
}
