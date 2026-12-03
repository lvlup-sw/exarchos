/** The invoice list of the billing area: the status filter chips, and the table or the empty state. */
import { daysBetween, formatDay } from '#dates';
import { badge, chip, emptyState, escapeHtml } from '#kit';
import { formatMoney } from '#money';

import { filterHref, invoiceHref } from '../app/routes.js';
import { classNames, joinLines } from '../lib/html.js';

/** The filters of the list, in the order of the chips. */
export const FILTERS = [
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

/** The columns of the table, from left to right. */
const COLUMNS = [
  { id: 'number', label: 'Invoice' },
  { id: 'customer', label: 'Customer' },
  { id: 'due', label: 'Due' },
  { id: 'status', label: 'Status' },
  { id: 'amount', label: 'Amount' },
];

/** Above this count of days late, the late note gives the limit and a plus sign. */
const LATE_LIMIT_DAYS = 90;

/** The text of the empty state for each case. */
const EMPTY_TEXT = {
  filter: { title: 'No invoices', body: 'No invoice has this status.' },
  account: { title: 'No invoices', body: 'The account has no invoices yet.' },
};

/** Returns a known filter. A missing or unknown filter gives `all`. */
export function normalizeFilter(filter) {
  return FILTERS.some((entry) => entry.id === filter) ? filter : 'all';
}

/** Returns the count of days that an invoice is late on one day. A day that is not late gives 0 or less. */
function daysLate(invoice, today) {
  if (typeof invoice.dueOn !== 'string' || invoice.dueOn === '') return 0;
  return daysBetween(invoice.dueOn, today);
}

/** Tells if an invoice still has an amount to pay. */
function hasBalance(invoice) {
  return (invoice.paidMinor ?? 0) < invoice.totalMinor;
}

/**
 * Returns the status that the list shows for an invoice on one day. An open invoice is overdue
 * from the day after its due date, and only while an amount is still due.
 */
export function invoiceStatus(invoice, today) {
  if (invoice.status === 'open' && hasBalance(invoice) && daysLate(invoice, today) > 0) return 'overdue';
  return invoice.status;
}

/** Tells if the list shows an invoice under a filter on one day. The list never shows a void invoice. */
export function matchesFilter(invoice, filter, today) {
  const status = invoiceStatus(invoice, today);
  if (!(status in STATUS_VIEW)) return false;
  switch (normalizeFilter(filter)) {
    case 'all':
      return true;
    case 'open':
      return status === 'open' || status === 'overdue';
    default:
      return status === normalizeFilter(filter);
  }
}

/** Compares two invoice numbers, so that `INV-999` comes before `INV-1000`. */
function compareNumbers(left, right) {
  return String(left).localeCompare(String(right), 'en', { numeric: true });
}

/**
 * Returns a new list of the invoices in the order of the list: the earliest due date first, then
 * the lowest invoice number. An invoice without a due date comes last.
 */
export function sortInvoices(invoices) {
  return [...invoices].sort((left, right) => {
    const leftDue = left.dueOn || null;
    const rightDue = right.dueOn || null;
    if (leftDue !== rightDue) {
      if (leftDue === null) return 1;
      if (rightDue === null) return -1;
      return leftDue < rightDue ? -1 : 1;
    }
    return compareNumbers(left.number, right.number);
  });
}

/** Returns the late note of an invoice on one day, such as `27d overdue`, or an empty text. */
export function lateNote(invoice, today) {
  if (invoiceStatus(invoice, today) !== 'overdue') return '';
  const days = daysLate(invoice, today);
  return days > LATE_LIMIT_DAYS ? `${LATE_LIMIT_DAYS}d+ overdue` : `${days}d overdue`;
}

/** Returns the filter bar with one chip for each filter. */
function renderFilters(current) {
  const chips = FILTERS.map((entry) => chip({ label: entry.label, href: filterHref(entry.id), selected: entry.id === current }));
  return `<nav class="invoice-list__filters" data-region="invoice-filters" aria-label="Invoice status">${chips.join('')}</nav>`;
}

/** Returns the Due cell: the day, and the late note of an overdue row. */
function dueCell(invoice, today) {
  const note = lateNote(invoice, today);
  const day = invoice.dueOn ? formatDay(invoice.dueOn) : '—';
  const noteHtml = note === '' ? '' : ` <span class="invoice-list__late-note">${escapeHtml(note)}</span>`;
  return `<td class="invoice-list__due" data-col="due">${escapeHtml(day)}${noteHtml}</td>`;
}

/** Returns one row of the table. */
function renderRow(invoice, today) {
  const status = invoiceStatus(invoice, today);
  const view = STATUS_VIEW[status];
  const rowClass = classNames('invoice-list__row', status === 'overdue' && 'invoice-list__row--overdue');
  return [
    `<tr class="${rowClass}" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${status}">`,
    `<td data-col="number"><a class="invoice-list__link" href="${escapeHtml(invoiceHref(invoice.id))}">${escapeHtml(invoice.number)}</a></td>`,
    `<td class="invoice-list__customer" data-col="customer">${escapeHtml(invoice.customer)}</td>`,
    dueCell(invoice, today),
    `<td data-col="status">${badge({ tone: view.tone, label: view.label })}</td>`,
    `<td class="invoice-list__amount" data-col="amount">${escapeHtml(formatMoney(invoice.totalMinor, invoice.currency))}</td>`,
    '</tr>',
  ].join('');
}

/** Returns the header cell of one column. */
function headerCell(column) {
  const className = classNames(
    'invoice-list__heading',
    column.id === 'customer' && 'invoice-list__customer',
    column.id === 'amount' && 'invoice-list__amount',
  );
  return `<th class="${className}" scope="col" data-col="${column.id}">${column.label}</th>`;
}

/** Returns the table of the rows. */
function renderTable(rows, today) {
  return [
    '<table class="invoice-list__table">',
    `<thead><tr>${COLUMNS.map(headerCell).join('')}</tr></thead>`,
    `<tbody>${rows.map((invoice) => renderRow(invoice, today)).join('')}</tbody>`,
    '</table>',
  ].join('');
}

/** Returns the empty state. The text tells if the account has no invoice or the filter matches none. */
function renderEmpty(accountIsEmpty) {
  const text = accountIsEmpty ? EMPTY_TEXT.account : EMPTY_TEXT.filter;
  return `<div class="invoice-list__empty" data-state="empty">${emptyState(text)}</div>`;
}

/**
 * Returns the HTML of the invoice list for `options.filter` and `options.today`: the filter chips,
 * and the table or the empty state. An unknown filter shows All.
 */
export function renderInvoiceList(invoices, options = {}) {
  const filter = normalizeFilter(options.filter);
  const today = options.today;
  const listed = invoices.filter((invoice) => matchesFilter(invoice, 'all', today));
  const rows = sortInvoices(listed.filter((invoice) => matchesFilter(invoice, filter, today)));
  const accountIsEmpty = filter === 'all' && listed.length === 0;
  return joinLines([
    '<div class="invoice-list" data-region="invoices">',
    renderFilters(filter),
    rows.length === 0 ? renderEmpty(accountIsEmpty) : renderTable(rows, today),
    '</div>',
  ]);
}
