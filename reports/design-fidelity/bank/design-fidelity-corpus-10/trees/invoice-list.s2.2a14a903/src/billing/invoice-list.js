/** The invoice list of the billing area: status filters, a sorted table and a late note. */
import { daysBetween, formatDay } from '#dates';
import { badge, chip, emptyState, escapeHtml } from '#kit';
import { formatMoney } from '#money';

import { filterHref, invoiceHref } from '../app/routes.js';
import { joinLines } from '../lib/html.js';

/** The filters in the order of the chips, with the label of each chip. */
const FILTERS = [
  ['all', 'All'],
  ['draft', 'Draft'],
  ['open', 'Open'],
  ['overdue', 'Overdue'],
  ['paid', 'Paid'],
];

/** The label and the badge tone of each status that the list shows. */
const STATUS_VIEW = {
  draft: { label: 'Draft', tone: 'neutral' },
  open: { label: 'Open', tone: 'info' },
  overdue: { label: 'Overdue', tone: 'danger' },
  paid: { label: 'Paid', tone: 'success' },
  void: { label: 'Void', tone: 'neutral' },
};

/** The count of late days above which the late note adds a plus sign. */
const LATE_NOTE_LIMIT = 90;

/** Returns the status that the list shows for an invoice on one day. An open invoice is overdue from the day after its due day. */
export function invoiceStatus(invoice, today) {
  if (invoice.status === 'open' && daysBetween(invoice.dueOn, today) > 0) return 'overdue';
  return invoice.status;
}

/** Returns a known filter. A missing or unknown filter gives all. */
function filterOf(filter) {
  return FILTERS.some(([name]) => name === filter) ? filter : 'all';
}

/** Tells if the list shows an invoice under a filter on one day. A void invoice shows under no filter. */
export function matchesFilter(invoice, filter, today) {
  const status = invoiceStatus(invoice, today);
  if (status === 'void') return false;
  switch (filterOf(filter)) {
    case 'all':
      return true;
    case 'open':
      return status === 'open' || status === 'overdue';
    default:
      return status === filterOf(filter);
  }
}

/** Returns a new list of the invoices in the order of the list: due date first, then invoice number. */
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
  return days > LATE_NOTE_LIMIT ? `${LATE_NOTE_LIMIT}d+ overdue` : `${days}d overdue`;
}

/** Returns the filter bar with one chip for each filter. */
function renderFilters(current) {
  const chips = FILTERS.map(([name, label]) => chip({ label, href: filterHref(name), selected: name === current }));
  return `<nav class="invoice-list__filters" data-region="invoice-filters" aria-label="Invoice status">${chips.join('')}</nav>`;
}

/** Returns one row of the table. */
function renderRow(invoice, today) {
  const status = invoiceStatus(invoice, today);
  const view = STATUS_VIEW[status];
  const note = lateNote(invoice, today);
  const noteHtml = note === '' ? '' : ` <span class="invoice-list__note">${escapeHtml(note)}</span>`;
  const late = status === 'overdue' ? ' invoice-list__row--late' : '';
  return [
    `<tr class="invoice-list__row${late}" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${status}">`,
    `<td class="invoice-list__cell" data-col="number"><a class="invoice-list__link" href="${escapeHtml(invoiceHref(invoice.id))}">${escapeHtml(invoice.number)}</a></td>`,
    `<td class="invoice-list__cell" data-col="customer">${escapeHtml(invoice.customer)}</td>`,
    `<td class="invoice-list__cell invoice-list__due" data-col="due">${formatDay(invoice.dueOn)}${noteHtml}</td>`,
    `<td class="invoice-list__cell" data-col="status">${badge({ tone: view.tone, label: view.label })}</td>`,
    `<td class="invoice-list__cell" data-col="amount">${formatMoney(invoice.totalMinor, invoice.currency)}</td>`,
    '</tr>',
  ].join('');
}

/** Returns the table of the rows. */
function renderTable(rows, today) {
  const head = [
    ['number', 'Invoice'],
    ['customer', 'Customer'],
    ['due', 'Due'],
    ['status', 'Status'],
    ['amount', 'Amount'],
  ].map(([col, label]) => `<th class="invoice-list__head" data-col="${col}" scope="col">${label}</th>`);
  return [
    '<table class="invoice-list__table">',
    `<thead><tr>${head.join('')}</tr></thead>`,
    `<tbody>${rows.map((invoice) => renderRow(invoice, today)).join('')}</tbody>`,
    '</table>',
  ].join('');
}

/** Returns the empty state. Under a filter other than All, a link below it leads back to the list with All. */
function renderEmpty(filter) {
  const back = filter === 'all' ? '' : chip({ label: 'Show all invoices', href: filterHref('all') });
  const state = emptyState({ title: 'No invoices', body: 'No invoice has this status.' });
  return `<div class="invoice-list__empty" data-state="empty">${state}${back}</div>`;
}

/** Returns the HTML of the invoice list: the filter chips, and the table or the empty state. */
export function renderInvoiceList(invoices, options = {}) {
  const filter = filterOf(options.filter);
  const { today } = options;
  const rows = sortInvoices(invoices.filter((invoice) => matchesFilter(invoice, filter, today)));
  const body = rows.length === 0 ? renderEmpty(filter) : renderTable(rows, today);
  return joinLines([
    '<div class="invoice-list" data-region="invoices">',
    renderFilters(filter),
    body,
    '</div>',
  ]);
}
