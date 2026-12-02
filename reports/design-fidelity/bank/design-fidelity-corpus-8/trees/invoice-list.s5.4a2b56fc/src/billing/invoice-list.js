/** The invoice list of the billing area: the filter chips, and the table of invoices or the empty state. */
import { daysBetween, formatDay } from '#dates';
import { badge, chip, emptyState, escapeHtml } from '#kit';
import { formatMoney } from '#money';

import { filterHref, invoiceHref } from '../app/routes.js';
import { classNames } from '../lib/html.js';

/** The filters of the filter bar, in the order of the chips. */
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
  void: { label: 'Void', tone: 'neutral' },
};

/** The columns of the table, from left to right. */
const COLUMNS = [
  { id: 'number', label: 'Invoice' },
  { id: 'customer', label: 'Customer' },
  { id: 'due', label: 'Due' },
  { id: 'status', label: 'Status' },
  { id: 'amount', label: 'Amount' },
];

/** The count of late days above which the late note stops counting. */
const LATE_NOTE_CAP = 90;

/** Returns a known filter. A missing or unknown filter gives `all`. */
export function normalizeFilter(filter) {
  return FILTERS.some((entry) => entry.id === filter) ? filter : 'all';
}

/** Returns the count of days that an invoice is past its due date on one day. */
function daysLate(invoice, today) {
  return daysBetween(invoice.dueOn, today);
}

/** Returns the status that the list shows for an invoice on one day. */
export function invoiceStatus(invoice, today) {
  if (invoice.status === 'open' && daysLate(invoice, today) > 0) return 'overdue';
  return invoice.status;
}

/** Tells if the list shows an invoice under a filter on one day. A void invoice shows under no filter. */
export function matchesFilter(invoice, filter, today) {
  const status = invoiceStatus(invoice, today);
  if (status === 'void') return false;
  const known = normalizeFilter(filter);
  return known === 'all' || status === known;
}

/** Returns a new list of the invoices in the order of the list: by due date, earliest first, then by number. */
export function sortInvoices(invoices) {
  return [...invoices].sort(
    (left, right) => left.dueOn.localeCompare(right.dueOn) || String(left.number).localeCompare(String(right.number)),
  );
}

/** Returns the late note of an invoice on one day, or an empty text. */
export function lateNote(invoice, today) {
  if (invoiceStatus(invoice, today) !== 'overdue') return '';
  const days = daysLate(invoice, today);
  return days > LATE_NOTE_CAP ? `${LATE_NOTE_CAP}d+ overdue` : `${days}d overdue`;
}

/** Returns the filter bar with one chip for each filter. */
function renderFilters(current) {
  const chips = FILTERS.map((entry) => chip({ label: entry.label, href: filterHref(entry.id), selected: entry.id === current }));
  return `<nav class="invoice-list__filters" data-region="invoice-filters" aria-label="Status filter">${chips.join('')}</nav>`;
}

/** Returns the header row of the table. */
function renderHead() {
  const cells = COLUMNS.map((column) => `<th scope="col" class="invoice-list__cell invoice-list__cell--${column.id}" data-col="${column.id}">${column.label}</th>`);
  return `<thead><tr>${cells.join('')}</tr></thead>`;
}

/** Returns one row of the table for an invoice on one day. */
function renderRow(invoice, today) {
  const status = invoiceStatus(invoice, today);
  const view = STATUS_VIEW[status] ?? STATUS_VIEW.draft;
  const note = lateNote(invoice, today);
  const due = `${escapeHtml(formatDay(invoice.dueOn))}${note === '' ? '' : ` <span class="invoice-list__late-note">${escapeHtml(note)}</span>`}`;
  const cells = {
    number: `<a class="invoice-list__link" href="${escapeHtml(invoiceHref(invoice.id))}">${escapeHtml(invoice.number)}</a>`,
    customer: escapeHtml(invoice.customer),
    due,
    status: badge({ tone: view.tone, label: view.label }),
    amount: escapeHtml(formatMoney(invoice.totalMinor, invoice.currency)),
  };
  const tds = COLUMNS.map((column) => `<td class="invoice-list__cell invoice-list__cell--${column.id}" data-col="${column.id}">${cells[column.id]}</td>`);
  const rowClass = classNames('invoice-list__row', status === 'overdue' && 'invoice-list__row--overdue');
  return `<tr class="${rowClass}" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${escapeHtml(status)}">${tds.join('')}</tr>`;
}

/** Returns the empty state of the list. */
function renderEmpty() {
  return `<div class="invoice-list__empty" data-state="empty">${emptyState({ title: 'No invoices', body: 'No invoice has this status.' })}</div>`;
}

/**
 * Returns the HTML of the invoice list: the filter chips, and the table or the empty state.
 * `options.filter` is the status filter and `options.today` is the day that the list shows.
 */
export function renderInvoiceList(invoices, options = {}) {
  const { today } = options;
  const filter = normalizeFilter(options.filter);
  const shown = sortInvoices(invoices.filter((invoice) => matchesFilter(invoice, filter, today)));
  const body =
    shown.length === 0
      ? renderEmpty()
      : `<table class="invoice-list__table">${renderHead()}<tbody>${shown.map((invoice) => renderRow(invoice, today)).join('')}</tbody></table>`;
  return `<div id="statement-table" class="invoice-list" data-region="invoices" data-filter="${filter}">${renderFilters(filter)}${body}</div>`;
}
