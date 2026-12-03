/** The invoice list of the billing area: the filter chips, and the table of invoices or the empty state. */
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

/** The label and the kit tone of the badge of each status that the list shows. */
const BADGES = {
  draft: { label: 'Draft', tone: 'neutral' },
  open: { label: 'Open', tone: 'info' },
  overdue: { label: 'Overdue', tone: 'danger' },
  paid: { label: 'Paid', tone: 'success' },
};

/** The count of late days above which the late note shows a cap. */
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

/** Returns the status that the list shows for an invoice on one day. An open invoice past its due day is overdue. */
export function invoiceStatus(invoice, today) {
  if (invoice.status === 'open' && daysBetween(invoice.dueOn, today) > 0) return 'overdue';
  return invoice.status;
}

/** Tells if the list shows an invoice under a filter on one day. Open includes overdue, and void never shows. */
export function matchesFilter(invoice, filter, today) {
  const status = invoiceStatus(invoice, today);
  if (status === 'void') return false;
  const known = normalizeFilter(filter);
  if (known === 'all') return true;
  if (known === 'open') return status === 'open' || status === 'overdue';
  return status === known;
}

/** Returns the numeric part of an invoice number. */
function numberKey(invoice) {
  const digits = /\d+/.exec(String(invoice.number));
  return digits === null ? Number.POSITIVE_INFINITY : Number(digits[0]);
}

/** Returns a new list of the invoices in the order of the list: due date, then invoice number. */
export function sortInvoices(invoices) {
  return [...invoices].sort((left, right) => {
    const byDue = daysBetween(right.dueOn, left.dueOn);
    if (byDue !== 0) return byDue;
    const leftKey = numberKey(left);
    const rightKey = numberKey(right);
    if (leftKey !== rightKey) return leftKey < rightKey ? -1 : 1;
    return String(left.number).localeCompare(String(right.number));
  });
}

/** Returns the late note of an invoice on one day, or an empty text. Above 90 days the note shows a cap. */
export function lateNote(invoice, today) {
  if (invoiceStatus(invoice, today) !== 'overdue') return '';
  const days = daysBetween(invoice.dueOn, today);
  return days > LATE_CAP_DAYS ? `${LATE_CAP_DAYS}d+ overdue` : `${days}d overdue`;
}

/** Returns the filter bar with one chip for each filter. */
function renderFilters(current) {
  const chips = FILTERS.map((entry) => chip({ label: entry.label, href: filterHref(entry.id), selected: entry.id === current }));
  return `<nav class="invoice-list__filters" data-region="invoice-filters" aria-label="Invoice status">${chips.join('')}</nav>`;
}

/** Returns the header row of the table. */
function renderHead() {
  const cells = COLUMNS.map(
    (column) => `<th scope="col" class="invoice-list__cell invoice-list__cell--${column.id}" data-col="${column.id}">${column.label}</th>`,
  );
  return `<thead><tr>${cells.join('')}</tr></thead>`;
}

/** Returns one row of the table for an invoice on one day. */
function renderRow(invoice, today) {
  const status = invoiceStatus(invoice, today);
  const note = lateNote(invoice, today);
  const noteHtml = note === '' ? '' : ` <span class="invoice-list__late-note">${escapeHtml(note)}</span>`;
  const { label, tone } = BADGES[status];
  const cells = [
    `<td class="invoice-list__cell invoice-list__cell--number" data-col="number"><a class="invoice-list__link" href="${escapeHtml(invoiceHref(invoice.id))}">${escapeHtml(invoice.number)}</a></td>`,
    `<td class="invoice-list__cell invoice-list__cell--customer" data-col="customer">${escapeHtml(invoice.customer)}</td>`,
    `<td class="invoice-list__cell invoice-list__cell--due" data-col="due">${escapeHtml(formatDay(invoice.dueOn))}${noteHtml}</td>`,
    `<td class="invoice-list__cell invoice-list__cell--status" data-col="status">${badge({ tone, label })}</td>`,
    `<td class="invoice-list__cell invoice-list__cell--amount" data-col="amount">${escapeHtml(formatMoney(invoice.totalMinor, invoice.currency))}</td>`,
  ];
  const rowClass = classNames('invoice-list__row', status === 'overdue' && 'invoice-list__row--overdue');
  return `<tr class="${rowClass}" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${status}">${cells.join('')}</tr>`;
}

/** Returns the HTML of the invoice list: the filter chips, and the table or the empty state. */
export function renderInvoiceList(invoices, options = {}) {
  const filter = normalizeFilter(options.filter);
  const { today } = options;
  const shown = sortInvoices(invoices.filter((invoice) => matchesFilter(invoice, filter, today)));
  const body =
    shown.length === 0
      ? `<div class="invoice-list__empty" data-state="empty">${emptyState({ title: 'No invoices', body: 'No invoice has this status.' })}</div>`
      : joinLines([
          '<table class="invoice-list__table">',
          renderHead(),
          `<tbody>${shown.map((invoice) => renderRow(invoice, today)).join('')}</tbody>`,
          '</table>',
        ]);
  return joinLines([`<div class="invoice-list" data-region="invoices" data-filter="${filter}">`, renderFilters(filter), body, '</div>']);
}
