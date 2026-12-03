/** The invoice list of the billing area. It shows each invoice with a status, a filter bar and a late note. */
import { daysBetween, formatDay } from '#dates';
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

/** The label and the badge tone of each status. */
const STATUS_VIEW = {
  draft: { label: 'Draft', tone: 'neutral' },
  open: { label: 'Open', tone: 'info' },
  overdue: { label: 'Overdue', tone: 'danger' },
  paid: { label: 'Paid', tone: 'success' },
};

/** The count of days above which the late note stops counting. */
const LATE_NOTE_CAP = 90;

/** Returns the status that the list shows for an invoice on one day. An invoice due today is still open. */
export function invoiceStatus(invoice, today) {
  if (invoice.status === 'open' && daysBetween(invoice.dueOn, today) > 0) return 'overdue';
  return invoice.status;
}

/** Tells if the list shows an invoice under a filter on one day. A void invoice shows under no filter. */
export function matchesFilter(invoice, filter, today) {
  const status = invoiceStatus(invoice, today);
  if (status === 'void') return false;
  return filter === 'all' || status === filter;
}

/** Returns a new list of the invoices by due date, and by invoice number for the same due date. */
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
  const days = daysBetween(invoice.dueOn, today);
  return days > LATE_NOTE_CAP ? `${LATE_NOTE_CAP}d+ overdue` : `${days}d overdue`;
}

/** Returns the filter bar with one selected chip. */
function renderFilters(selected) {
  const chips = FILTERS.map(({ id, label }) => chip({ label, href: filterHref(id), selected: id === selected }));
  return `<nav class="invoice-filters" data-region="invoice-filters" aria-label="Invoice filters">${chips.join('')}</nav>`;
}

/** Returns the header row of the table. */
function renderHead() {
  const cell = (col, label, extra = '') => `<th class="invoice-list__cell${extra}" data-col="${col}" scope="col">${label}</th>`;
  return [
    '<thead><tr>',
    cell('number', 'Invoice'),
    cell('customer', 'Customer'),
    cell('due', 'Due'),
    cell('status', 'Status'),
    cell('amount', 'Amount', ' invoice-list__cell--amount'),
    '</tr></thead>',
  ].join('');
}

/** Returns one row of the table. */
function renderRow(invoice, today) {
  const status = invoiceStatus(invoice, today);
  const note = lateNote(invoice, today);
  const noteHtml = note === '' ? '' : `<span class="invoice-list__note">${escapeHtml(note)}</span>`;
  return [
    `<tr class="invoice-list__row" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${status}">`,
    `<td class="invoice-list__cell" data-col="number"><a class="invoice-list__link" href="${escapeHtml(invoiceHref(invoice.id))}">${escapeHtml(invoice.number)}</a></td>`,
    `<td class="invoice-list__cell" data-col="customer">${escapeHtml(invoice.customer)}</td>`,
    `<td class="invoice-list__cell invoice-list__cell--due" data-col="due">${formatDay(invoice.dueOn)}${noteHtml}</td>`,
    `<td class="invoice-list__cell" data-col="status">${badge(STATUS_VIEW[status])}</td>`,
    `<td class="invoice-list__cell invoice-list__cell--amount" data-col="amount">${escapeHtml(formatMoney(invoice.totalMinor, invoice.currency))}</td>`,
    '</tr>',
  ].join('');
}

/** Returns the HTML of the invoice list: the filter chips, and the table or the empty state. */
export function renderInvoiceList(invoices, options = {}) {
  const { today } = options;
  const filter = FILTERS.some(({ id }) => id === options.filter) ? options.filter : 'all';
  const rows = sortInvoices(invoices.filter((invoice) => matchesFilter(invoice, filter, today)));
  const body =
    rows.length === 0
      ? `<div data-state="empty" class="invoice-list__empty">${emptyState({ title: 'No invoices', body: 'No invoice has this status.' })}</div>`
      : `<table class="invoice-list__table">${renderHead()}<tbody>${rows.map((invoice) => renderRow(invoice, today)).join('')}</tbody></table>`;
  return joinLines(['<div class="invoice-list" data-region="invoices">', renderFilters(filter), body, '</div>']);
}
