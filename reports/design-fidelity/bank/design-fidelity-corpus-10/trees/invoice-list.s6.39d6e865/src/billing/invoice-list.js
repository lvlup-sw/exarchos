/** The invoice list of the billing area: status rules, filters, order, late note and HTML. */
import { daysBetween, formatDay } from '#dates';
import { badge, chip, emptyState, escapeHtml } from '#kit';
import { formatMoney } from '#money';

import { filterHref, invoiceHref } from '../app/routes.js';
import { joinLines } from '../lib/html.js';

/** The filters, in the order of the chips. */
const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'draft', label: 'Draft' },
  { id: 'open', label: 'Open' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'paid', label: 'Paid' },
];

/** The label and the kit tone of each status. */
const STATUS_BADGE = {
  draft: { label: 'Draft', tone: 'neutral' },
  open: { label: 'Open', tone: 'info' },
  overdue: { label: 'Overdue', tone: 'danger' },
  paid: { label: 'Paid', tone: 'success' },
};

/** The count of days above which the late note stops counting. */
const LATE_CAP_DAYS = 90;

/** Returns the count of days that an open invoice is late, or 0 when it is not late. */
function daysLate(invoice, today) {
  if (invoice.status !== 'open' || !invoice.dueOn) return 0;
  return Math.max(0, daysBetween(invoice.dueOn, today));
}

/** Returns the status that the list shows for an invoice on one day. */
export function invoiceStatus(invoice, today) {
  if (invoice.status === 'open' && daysLate(invoice, today) > 0) return 'overdue';
  return invoice.status;
}

/** Tells if the list shows an invoice under a filter on one day. */
export function matchesFilter(invoice, filter, today) {
  const status = invoiceStatus(invoice, today);
  if (status === 'void') return false;
  switch (filter) {
    case 'draft':
      return status === 'draft';
    case 'open':
      return status === 'open' || status === 'overdue';
    case 'overdue':
      return status === 'overdue';
    case 'paid':
      return status === 'paid';
    default:
      return true;
  }
}

/** Returns a new list of the invoices in the order of the list. */
export function sortInvoices(invoices) {
  const due = (invoice) => invoice.dueOn ?? '9999-12-31';
  return [...invoices].sort((left, right) => {
    if (due(left) !== due(right)) return due(left) < due(right) ? -1 : 1;
    return String(left.number).localeCompare(String(right.number), 'en', { numeric: true });
  });
}

/** Returns the late note of an invoice on one day, or an empty text. */
export function lateNote(invoice, today) {
  if (invoiceStatus(invoice, today) !== 'overdue') return '';
  const days = daysLate(invoice, today);
  return days > LATE_CAP_DAYS ? `${LATE_CAP_DAYS}d+ overdue` : `${days}d overdue`;
}

/** Returns the filter id of an option, with All for a missing or unknown value. */
function knownFilter(filter) {
  return FILTERS.some((entry) => entry.id === filter) ? filter : 'all';
}

/** Returns the HTML of one row. */
function renderRow(invoice, today) {
  const status = invoiceStatus(invoice, today);
  const note = lateNote(invoice, today);
  const due = invoice.dueOn ? escapeHtml(formatDay(invoice.dueOn)) : '';
  const noteHtml = note === '' ? '' : ` <span class="invoice-list__note">${escapeHtml(note)}</span>`;
  const { label, tone } = STATUS_BADGE[status];
  return (
    `<tr class="invoice-list__row" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${status}">` +
    `<td data-col="number"><a href="${escapeHtml(invoiceHref(invoice.id))}">${escapeHtml(invoice.number)}</a></td>` +
    `<td data-col="customer">${escapeHtml(invoice.customer)}</td>` +
    `<td class="invoice-list__due" data-col="due">${due}${noteHtml}</td>` +
    `<td data-col="status">${badge({ tone, label })}</td>` +
    `<td data-col="amount">${escapeHtml(formatMoney(invoice.totalMinor, invoice.currency))}</td>` +
    '</tr>'
  );
}

/** Returns the HTML of the invoice list: the filter chips, and the table or the empty state. */
export function renderInvoiceList(invoices, options = {}) {
  const { today } = options;
  const filter = knownFilter(options.filter);
  const chips = FILTERS.map((entry) => chip({ label: entry.label, href: filterHref(entry.id), selected: entry.id === filter }));
  const rows = sortInvoices(invoices.filter((invoice) => matchesFilter(invoice, filter, today)));
  const body =
    rows.length === 0
      ? `<div data-state="empty">${emptyState({ title: 'No invoices', body: 'No invoice has this status.' })}</div>`
      : joinLines([
          '<table class="invoice-list__table">',
          '<thead><tr><th data-col="number">Invoice</th><th data-col="customer">Customer</th><th data-col="due">Due</th><th data-col="status">Status</th><th data-col="amount">Amount</th></tr></thead>',
          `<tbody>${rows.map((invoice) => renderRow(invoice, today)).join('')}</tbody>`,
          '</table>',
        ]);
  return joinLines([
    '<div class="invoice-list" data-region="invoices">',
    `<div class="invoice-list__filters" data-region="invoice-filters">${chips.join('')}</div>`,
    body,
    '</div>',
  ]);
}
