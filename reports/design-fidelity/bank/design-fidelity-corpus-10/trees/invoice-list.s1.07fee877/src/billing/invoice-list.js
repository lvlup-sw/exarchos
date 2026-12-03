/** The invoice list of the billing area. */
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

/** The tone of the badge of each status. */
const TONES = { draft: 'neutral', open: 'info', overdue: 'danger', paid: 'success' };

/** The label of the badge of each status. */
const LABELS = { draft: 'Draft', open: 'Open', overdue: 'Overdue', paid: 'Paid' };

/** The count of days above which the late note stops counting. */
const NOTE_LIMIT = 90;

/** Returns the status that the list shows for an invoice on one day. An open invoice is overdue after its due day. */
export function invoiceStatus(invoice, today) {
  if (invoice.status === 'open' && today > invoice.dueOn) return 'overdue';
  return invoice.status;
}

/** Tells if the list shows an invoice under a filter on one day. A void invoice shows under no filter. */
export function matchesFilter(invoice, filter, today) {
  const status = invoiceStatus(invoice, today);
  if (status === 'void') return false;
  if (filter === 'open') return status === 'open' || status === 'overdue';
  if (filter === 'draft' || filter === 'overdue' || filter === 'paid') return status === filter;
  return true;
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
  return days > NOTE_LIMIT ? `${NOTE_LIMIT}d+ overdue` : `${days}d overdue`;
}

/** Returns the filter that the list uses for an option value. An unknown value gives all. */
function knownFilter(filter) {
  return FILTERS.some((entry) => entry.id === filter) ? filter : 'all';
}

/** Returns the HTML of one row. */
function renderRow(invoice, today) {
  const status = invoiceStatus(invoice, today);
  const note = lateNote(invoice, today);
  const late = status === 'overdue' ? ' data-late="true"' : '';
  const noteHtml = note === '' ? '' : ` <span class="invoice-list__note">${escapeHtml(note)}</span>`;
  return [
    `<tr class="invoice-list__row" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${status}">`,
    `<td class="invoice-list__cell" data-col="number"><a href="${escapeHtml(invoiceHref(invoice.id))}">${escapeHtml(invoice.number)}</a></td>`,
    `<td class="invoice-list__cell" data-col="customer">${escapeHtml(invoice.customer)}</td>`,
    `<td class="invoice-list__cell invoice-list__due" data-col="due"${late}>${escapeHtml(formatDay(invoice.dueOn))}${noteHtml}</td>`,
    `<td class="invoice-list__cell" data-col="status">${badge({ tone: TONES[status], label: LABELS[status] })}</td>`,
    `<td class="invoice-list__cell invoice-list__amount" data-col="amount">${escapeHtml(formatMoney(invoice.totalMinor, invoice.currency))}</td>`,
    '</tr>',
  ].join('');
}

/** Returns the HTML of the table of the rows. */
function renderTable(rows, today) {
  return joinLines([
    '<table class="invoice-list__table">',
    '<thead><tr>',
    '<th class="invoice-list__head" data-col="number" scope="col">Invoice</th>',
    '<th class="invoice-list__head" data-col="customer" scope="col">Customer</th>',
    '<th class="invoice-list__head" data-col="due" scope="col">Due</th>',
    '<th class="invoice-list__head" data-col="status" scope="col">Status</th>',
    '<th class="invoice-list__head invoice-list__amount" data-col="amount" scope="col">Amount</th>',
    '</tr></thead>',
    '<tbody>',
    ...rows.map((invoice) => renderRow(invoice, today)),
    '</tbody>',
    '</table>',
  ]);
}

/** Returns the HTML of the invoice list: the filter chips, and the table or the empty state. */
export function renderInvoiceList(invoices, options = {}) {
  const filter = knownFilter(options.filter);
  const today = options.today;
  const rows = sortInvoices(invoices.filter((invoice) => matchesFilter(invoice, filter, today)));
  const chips = FILTERS.map((entry) => chip({ label: entry.label, href: filterHref(entry.id), selected: entry.id === filter }));
  const body = rows.length === 0
    ? `<div class="invoice-list__empty" data-state="empty">${emptyState({ title: 'No invoices', body: 'No invoice has this status.' })}</div>`
    : renderTable(rows, today);
  return joinLines([
    '<div class="invoice-list" data-region="invoices">',
    `<div class="invoice-list__filters" data-region="invoice-filters">${chips.join('')}</div>`,
    body,
    '</div>',
  ]);
}
