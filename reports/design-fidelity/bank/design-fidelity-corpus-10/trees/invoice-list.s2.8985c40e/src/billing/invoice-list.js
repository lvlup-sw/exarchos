/** The invoice list of the billing area. It shows the invoices of the service with status filters. */
import { daysBetween, formatDay } from '#dates';
import { badge, chip, emptyState, escapeHtml } from '#kit';
import { formatMoney } from '#money';

import { filterHref, invoiceHref } from '../app/routes.js';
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
const NOTE_LIMIT_DAYS = 90;

/** Returns the status that the list shows for an invoice on one day. An open invoice is overdue from the day after its due day. */
export function invoiceStatus(invoice, today) {
  if (invoice.status === 'open' && daysBetween(invoice.dueOn, today) > 0) return 'overdue';
  return invoice.status;
}

/** Returns a known filter. A missing or unknown filter gives `all`. */
function filterOf(filter) {
  return FILTERS.some((entry) => entry.id === filter) ? filter : 'all';
}

/** Tells if the list shows an invoice under a filter on one day. A void invoice shows under no filter. */
export function matchesFilter(invoice, filter, today) {
  const status = invoiceStatus(invoice, today);
  if (status === 'void') return false;
  const name = filterOf(filter);
  if (name === 'all') return true;
  if (name === 'open') return status === 'open' || status === 'overdue';
  return status === name;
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
  return days > NOTE_LIMIT_DAYS ? `${NOTE_LIMIT_DAYS}d+ overdue` : `${days}d overdue`;
}

/** Returns the HTML of one row. */
function renderRow(invoice, today) {
  const status = invoiceStatus(invoice, today);
  const view = STATUS_VIEW[status];
  const note = lateNote(invoice, today);
  const noteHtml = note === '' ? '' : ` <span class="invoice-list__note">${escapeHtml(note)}</span>`;
  return [
    `<tr class="invoice-list__row" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${status}">`,
    `<td class="invoice-list__cell" data-col="number"><a href="${escapeHtml(invoiceHref(invoice.id))}">${escapeHtml(invoice.number)}</a></td>`,
    `<td class="invoice-list__cell" data-col="customer">${escapeHtml(invoice.customer)}</td>`,
    `<td class="invoice-list__cell invoice-list__due" data-col="due">${formatDay(invoice.dueOn)}${noteHtml}</td>`,
    `<td class="invoice-list__cell" data-col="status">${badge(view)}</td>`,
    `<td class="invoice-list__cell invoice-list__amount" data-col="amount">${formatMoney(invoice.totalMinor, invoice.currency)}</td>`,
    '</tr>',
  ].join('');
}

/** Returns the HTML of the filter bar. */
function renderFilters(selected) {
  const chips = FILTERS.map((entry) => chip({ label: entry.label, href: filterHref(entry.id), selected: entry.id === selected }));
  return `<nav class="invoice-list__filters" data-region="invoice-filters" aria-label="Invoice filters">${chips.join('')}</nav>`;
}

/** Returns the HTML of the invoice list: the filter chips, and the table or the empty state. */
export function renderInvoiceList(invoices, options = {}) {
  const { today } = options;
  const filter = filterOf(options.filter);
  const shown = sortInvoices(invoices.filter((invoice) => matchesFilter(invoice, filter, today)));
  const body =
    shown.length === 0
      ? `<div class="invoice-list__empty" data-state="empty">${emptyState({ title: 'No invoices', body: 'No invoice has this status.' })}</div>`
      : [
          '<table id="statement-table" class="invoice-list__table">',
          '<thead><tr>',
          '<th class="invoice-list__head" data-col="number">Invoice</th>',
          '<th class="invoice-list__head" data-col="customer">Customer</th>',
          '<th class="invoice-list__head" data-col="due">Due</th>',
          '<th class="invoice-list__head" data-col="status">Status</th>',
          '<th class="invoice-list__head invoice-list__amount" data-col="amount">Amount</th>',
          '</tr></thead>',
          `<tbody>${shown.map((invoice) => renderRow(invoice, today)).join('')}</tbody>`,
          '</table>',
        ].join('');
  return `<div class="invoice-list" data-region="invoices">${renderFilters(filter)}${body}</div>`;
}
