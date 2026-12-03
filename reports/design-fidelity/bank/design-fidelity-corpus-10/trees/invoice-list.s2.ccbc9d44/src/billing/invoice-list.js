/** The invoice list of the billing area: the status filter chips, and the table or the empty state. */
import { daysBetween, formatDay } from '#dates';
import { badge, chip, emptyState, escapeHtml } from '#kit';
import { formatMoney } from '#money';

import { filterHref, invoiceHref } from '../app/routes.js';
import { classNames } from '../lib/html.js';

/** The filters of the list, in the order of the chips. */
const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'draft', label: 'Draft' },
  { id: 'open', label: 'Open' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'paid', label: 'Paid' },
];

/** The label and the kit tone of the badge of each status that a row shows. */
const BADGES = {
  draft: { label: 'Draft', tone: 'neutral' },
  open: { label: 'Open', tone: 'info' },
  overdue: { label: 'Overdue', tone: 'danger' },
  paid: { label: 'Paid', tone: 'success' },
};

/** The count of days after which the late note stops counting. */
const LATE_CAP_DAYS = 90;

/** The columns of the table, from left to right. */
const COLUMNS = [
  { id: 'number', label: 'Invoice' },
  { id: 'customer', label: 'Customer' },
  { id: 'due', label: 'Due' },
  { id: 'status', label: 'Status' },
  { id: 'amount', label: 'Amount' },
];

/** Returns a known filter. A missing or unknown filter gives `all`. */
export function normalizeFilter(filter) {
  return FILTERS.some((entry) => entry.id === filter) ? filter : 'all';
}

/** Returns the count of days that an invoice is late on one day. The due day itself is not late. */
function daysLate(invoice, today) {
  return daysBetween(invoice.dueOn, today);
}

/** Returns the status that the list shows for an invoice on one day. */
export function invoiceStatus(invoice, today) {
  if (invoice.status === 'open' && daysLate(invoice, today) > 0) return 'overdue';
  return invoice.status;
}

/**
 * Tells if the list shows an invoice under a filter on one day. A void invoice shows under no filter.
 * The Open filter shows the overdue invoices also, because they are still open.
 */
export function matchesFilter(invoice, filter, today) {
  const status = invoiceStatus(invoice, today);
  if (!(status in BADGES)) return false;
  const current = normalizeFilter(filter);
  if (current === 'all') return true;
  if (current === 'open') return status === 'open' || status === 'overdue';
  return status === current;
}

/** Returns a new list of the invoices by due date, earliest first, and then by invoice number, lowest first. */
export function sortInvoices(invoices) {
  return [...invoices].sort(
    (left, right) => left.dueOn.localeCompare(right.dueOn) || left.number.localeCompare(right.number, 'en', { numeric: true }),
  );
}

/** Returns the late note of an invoice on one day, or an empty text. Above 90 days the note reads `90d+ overdue`. */
export function lateNote(invoice, today) {
  if (invoiceStatus(invoice, today) !== 'overdue') return '';
  const days = daysLate(invoice, today);
  return days > LATE_CAP_DAYS ? `${LATE_CAP_DAYS}d+ overdue` : `${days}d overdue`;
}

/** Returns the filter bar with one chip for each filter. */
function renderFilters(current) {
  const chips = FILTERS.map((entry) => chip({ label: entry.label, href: filterHref(entry.id), selected: entry.id === current }));
  return `<nav class="invoice-list__filters" data-region="invoice-filters" aria-label="Status filters">${chips.join('')}</nav>`;
}

/** Returns one row of the table. The Amount cell shows the total of the invoice. */
function renderRow(invoice, today) {
  const status = invoiceStatus(invoice, today);
  const note = lateNote(invoice, today);
  const late = note === '' ? '' : `<span class="invoice-list__late">${escapeHtml(note)}</span>`;
  return [
    `<tr class="${classNames('invoice-list__row', status === 'overdue' && 'invoice-list__row--overdue')}" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${status}">`,
    `<td data-col="number"><a class="invoice-list__link" href="${escapeHtml(invoiceHref(invoice.id))}">${escapeHtml(invoice.number)}</a></td>`,
    `<td data-col="customer">${escapeHtml(invoice.customer)}</td>`,
    `<td data-col="due" class="invoice-list__due">${formatDay(invoice.dueOn)}${late === '' ? '' : ` ${late}`}</td>`,
    `<td data-col="status">${badge(BADGES[status])}</td>`,
    `<td data-col="amount">${formatMoney(invoice.totalMinor, invoice.currency)}</td>`,
    '</tr>',
  ].join('');
}

/** Returns the table of the invoices. */
function renderTable(invoices, today) {
  const head = COLUMNS.map((column) => `<th scope="col" data-col="${column.id}">${column.label}</th>`).join('');
  const rows = invoices.map((invoice) => renderRow(invoice, today)).join('');
  return `<table class="invoice-list__table" aria-label="Invoices"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table>`;
}

/** Returns the empty state for a filter. The All filter gets its own body, because then the account has no invoice. */
function renderEmpty(current) {
  const body = current === 'all' ? 'The account has no invoice yet.' : 'No invoice has this status.';
  return `<div class="invoice-list__empty" data-state="empty">${emptyState({ title: 'No invoices', body })}</div>`;
}

/** Returns the HTML of the invoice list: the filter chips, and the table or the empty state. */
export function renderInvoiceList(invoices, options = {}) {
  const { today } = options;
  const current = normalizeFilter(options.filter);
  const shown = sortInvoices(invoices.filter((invoice) => matchesFilter(invoice, current, today)));
  return [
    '<div class="invoice-list" data-region="invoices">',
    renderFilters(current),
    shown.length === 0 ? renderEmpty(current) : renderTable(shown, today),
    '</div>',
  ].join('');
}
