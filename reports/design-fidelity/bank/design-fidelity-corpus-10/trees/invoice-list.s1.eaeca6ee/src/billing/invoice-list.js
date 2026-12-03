/** The invoice list of the billing area. It shows the invoices of the service layer under a status filter. */
import { daysBetween, formatDay, todayIso } from '#dates';
import { badge, chip, emptyState, escapeHtml } from '#kit';
import { formatMoney } from '#money';

import { filterHref, invoiceHref } from '../app/routes.js';
import { joinLines } from '../lib/html.js';

/** The filters of the list, in the order of the chips, with the text of each chip. */
const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'draft', label: 'Draft' },
  { id: 'open', label: 'Open' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'paid', label: 'Paid' },
];

/** The text and the badge tone of each status. */
const STATUS_VIEW = {
  draft: { label: 'Draft', tone: 'neutral' },
  open: { label: 'Open', tone: 'info' },
  overdue: { label: 'Overdue', tone: 'danger' },
  paid: { label: 'Paid', tone: 'success' },
  void: { label: 'Void', tone: 'neutral' },
};

/** The count of days above which the late note stops counting. */
const NOTE_LIMIT_DAYS = 90;

/** Returns the count of days that an invoice is late on one day. It is 0 when the invoice is not late. */
function daysLate(invoice, today) {
  if (invoice.status !== 'open') return 0;
  return Math.max(0, daysBetween(invoice.dueOn, today));
}

/** Returns the status that the list shows for an invoice on one day. */
export function invoiceStatus(invoice, today = todayIso()) {
  return daysLate(invoice, today) > 0 ? 'overdue' : invoice.status;
}

/** Tells if the list shows an invoice under a filter on one day. A void invoice shows under no filter. */
export function matchesFilter(invoice, filter, today = todayIso()) {
  if (invoice.status === 'void') return false;
  if (filter === 'overdue') return invoiceStatus(invoice, today) === 'overdue';
  if (filter === 'draft' || filter === 'open' || filter === 'paid') return invoice.status === filter;
  return true;
}

/** Returns a new list of the invoices in the order of the list: due day first, then invoice number. */
export function sortInvoices(invoices) {
  return [...invoices].sort(
    (left, right) =>
      left.dueOn.localeCompare(right.dueOn) || left.number.localeCompare(right.number, 'en', { numeric: true }),
  );
}

/** Returns the late note of an invoice on one day, or an empty text. */
export function lateNote(invoice, today = todayIso()) {
  const days = daysLate(invoice, today);
  if (days === 0) return '';
  return days > NOTE_LIMIT_DAYS ? `${NOTE_LIMIT_DAYS}d+ overdue` : `${days}d overdue`;
}

/** Returns the filter chips. */
function renderFilters(filter) {
  const chips = FILTERS.map((entry) => chip({ label: entry.label, href: filterHref(entry.id), selected: entry.id === filter }));
  return `<div class="invoice-list__filters" data-region="invoice-filters">${chips.join('')}</div>`;
}

/** Returns the row of one invoice. */
function renderRow(invoice, today) {
  const status = invoiceStatus(invoice, today);
  const view = STATUS_VIEW[status];
  const note = lateNote(invoice, today);
  const noteHtml = note === '' ? '' : ` <span class="invoice-list__note">${escapeHtml(note)}</span>`;
  const dueClass = status === 'overdue' ? 'invoice-list__cell invoice-list__due invoice-list__due--late' : 'invoice-list__cell invoice-list__due';
  return (
    `<tr class="invoice-list__row" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${status}">` +
    `<td class="invoice-list__cell" data-col="number"><a class="invoice-list__link" href="${escapeHtml(invoiceHref(invoice.id))}">${escapeHtml(invoice.number)}</a></td>` +
    `<td class="invoice-list__cell" data-col="customer">${escapeHtml(invoice.customer)}</td>` +
    `<td class="${dueClass}" data-col="due">${escapeHtml(formatDay(invoice.dueOn))}${noteHtml}</td>` +
    `<td class="invoice-list__cell" data-col="status">${badge({ tone: view.tone, label: view.label })}</td>` +
    `<td class="invoice-list__cell invoice-list__amount" data-col="amount">${escapeHtml(formatMoney(invoice.totalMinor, invoice.currency))}</td>` +
    '</tr>'
  );
}

/** Returns the table of the rows. */
function renderTable(invoices, today) {
  const heads = [
    ['number', 'Invoice', ''],
    ['customer', 'Customer', ''],
    ['due', 'Due', ''],
    ['status', 'Status', ''],
    ['amount', 'Amount', ' invoice-list__amount'],
  ].map(([col, title, extra]) => `<th class="invoice-list__head${extra}" data-col="${col}" scope="col">${title}</th>`);
  return [
    '<table class="invoice-list__table">',
    `<thead><tr>${heads.join('')}</tr></thead>`,
    `<tbody>${invoices.map((invoice) => renderRow(invoice, today)).join('')}</tbody>`,
    '</table>',
  ].join('');
}

/** Returns the HTML of the invoice list: the filter chips, and the table or the empty state. */
export function renderInvoiceList(invoices, options = {}) {
  const today = options.today ?? todayIso();
  const filter = FILTERS.some((entry) => entry.id === options.filter) ? options.filter : 'all';
  const shown = sortInvoices(invoices.filter((invoice) => matchesFilter(invoice, filter, today)));
  const body =
    shown.length === 0
      ? `<div class="invoice-list__empty" data-state="empty">${emptyState({ title: 'No invoices', body: 'No invoice has this status.' })}</div>`
      : renderTable(shown, today);
  return joinLines(['<div class="invoice-list" data-region="invoices">', renderFilters(filter), body, '</div>']);
}
