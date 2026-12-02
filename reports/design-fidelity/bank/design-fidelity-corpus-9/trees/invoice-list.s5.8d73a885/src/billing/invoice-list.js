/** The invoice list of the billing area. It shows the invoices under a status filter. */
import { daysBetween, formatDay } from '#dates';
import { badge, chip, emptyState, escapeHtml } from '#kit';
import { formatMoney } from '#money';

import { filterHref, invoiceHref } from '../app/routes.js';
import { joinLines } from '../lib/html.js';

/** The filters of the list, in the order of the chips. */
const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'draft', label: 'Draft' },
  { key: 'open', label: 'Open' },
  { key: 'overdue', label: 'Overdue' },
  { key: 'paid', label: 'Paid' },
];

/** The text and the tone of the badge of each status. */
const BADGES = {
  draft: { label: 'Draft', tone: 'neutral' },
  open: { label: 'Open', tone: 'info' },
  overdue: { label: 'Overdue', tone: 'danger' },
  paid: { label: 'Paid', tone: 'success' },
  void: { label: 'Void', tone: 'neutral' },
};

/** The count of days after which the late note stops counting. */
const NOTE_CAP_DAYS = 90;

/** Returns the status that the list shows for an invoice on one day. */
export function invoiceStatus(invoice, today) {
  if (invoice.status === 'draft' || invoice.status === 'void' || invoice.status === 'paid') return invoice.status;
  if (invoice.totalMinor > 0 && invoice.paidMinor >= invoice.totalMinor) return 'paid';
  return daysBetween(invoice.dueOn, today) > 0 ? 'overdue' : 'open';
}

/** Tells if the list shows an invoice under a filter on one day. A void invoice shows under no filter. */
export function matchesFilter(invoice, filter, today) {
  const status = invoiceStatus(invoice, today);
  if (status === 'void') return false;
  return filter === 'all' || status === filter;
}

/** Returns a new list of the invoices in the order of the list. */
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
  return days > NOTE_CAP_DAYS ? `${NOTE_CAP_DAYS}d+ overdue` : `${days}d overdue`;
}

/** Returns the HTML of one row of the list. */
function renderRow(invoice, today) {
  const status = invoiceStatus(invoice, today);
  const note = lateNote(invoice, today);
  const noteHtml = note === '' ? '' : ` <span class="invoice-list__note">${escapeHtml(note)}</span>`;
  return [
    `<tr class="invoice-list__row" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${status}">`,
    `<td data-col="number"><a href="${escapeHtml(invoiceHref(invoice.id))}">${escapeHtml(invoice.number)}</a></td>`,
    `<td data-col="customer">${escapeHtml(invoice.customer)}</td>`,
    `<td data-col="due">${formatDay(invoice.dueOn)}${noteHtml}</td>`,
    `<td data-col="status">${badge(BADGES[status])}</td>`,
    `<td data-col="amount">${formatMoney(invoice.totalMinor, invoice.currency)}</td>`,
    '</tr>',
  ].join('');
}

/** Returns the HTML of the list: the filter chips, and the table or the empty state. */
export function renderInvoiceList(invoices, options = {}) {
  const { today, filter: requested = 'all' } = options;
  const filter = FILTERS.some((entry) => entry.key === requested) ? requested : 'all';
  const chips = FILTERS.map((entry) => chip({ label: entry.label, href: filterHref(entry.key), selected: entry.key === filter }));
  const shown = sortInvoices(invoices.filter((invoice) => matchesFilter(invoice, filter, today)));
  const body =
    shown.length === 0
      ? `<div class="invoice-list__empty" data-state="empty">${emptyState({ title: 'No invoices', body: 'No invoice has this status.' })}</div>`
      : [
          '<table class="invoice-list__table">',
          '<thead><tr><th data-col="number">Invoice</th><th data-col="customer">Customer</th><th data-col="due">Due</th><th data-col="status">Status</th><th data-col="amount">Amount</th></tr></thead>',
          `<tbody>${shown.map((invoice) => renderRow(invoice, today)).join('')}</tbody>`,
          '</table>',
        ].join('');
  return joinLines([
    '<div class="invoice-list" data-region="invoices">',
    `<div class="invoice-list__filters" data-region="invoice-filters">${chips.join('')}</div>`,
    body,
    '</div>',
  ]);
}
