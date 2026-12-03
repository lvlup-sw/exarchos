/** The invoice list of the billing area: status rules, filters, order and HTML. */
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

/** The label and the badge tone of each status that the list shows. */
const STATUS_VIEW = {
  draft: { label: 'Draft', tone: 'neutral' },
  open: { label: 'Open', tone: 'info' },
  overdue: { label: 'Overdue', tone: 'danger' },
  paid: { label: 'Paid', tone: 'success' },
};

/** The count of days above which the late note reads `90d+ overdue`. */
const LATE_NOTE_CAP = 90;

/** Returns a known filter id. A missing or unknown filter gives `all`. */
function normalizeFilter(filter) {
  return FILTERS.some((entry) => entry.id === filter) ? filter : 'all';
}

/** Returns the status that the list shows for an invoice on one day. An invoice is overdue from the day after its due day. */
export function invoiceStatus(invoice, today) {
  if (invoice.status === 'open' && daysBetween(invoice.dueOn, today) > 0) return 'overdue';
  return invoice.status;
}

/** Tells if the list shows an invoice under a filter on one day. A void invoice shows under no filter. */
export function matchesFilter(invoice, filter, today) {
  const status = invoiceStatus(invoice, today);
  if (status === 'void' || !(status in STATUS_VIEW)) return false;
  const wanted = normalizeFilter(filter);
  if (wanted === 'all') return true;
  if (wanted === 'open') return status === 'open' || status === 'overdue';
  return status === wanted;
}

/** Returns a new list of the invoices in the order of the list: earliest due date first, then lowest number. */
export function sortInvoices(invoices) {
  const order = (left, right) => (left < right ? -1 : left > right ? 1 : 0);
  return [...invoices].sort((left, right) => order(left.dueOn, right.dueOn) || order(left.number, right.number));
}

/** Returns the late note of an invoice on one day, or an empty text. */
export function lateNote(invoice, today) {
  if (invoiceStatus(invoice, today) !== 'overdue') return '';
  const days = daysBetween(invoice.dueOn, today);
  return days > LATE_NOTE_CAP ? `${LATE_NOTE_CAP}d+ overdue` : `${days}d overdue`;
}

/** Returns the HTML of one row. */
function renderRow(invoice, today) {
  const status = invoiceStatus(invoice, today);
  const view = STATUS_VIEW[status];
  const note = lateNote(invoice, today);
  const noteHtml = note === '' ? '' : ` <span class="invoice-list__note">${note}</span>`;
  return (
    `<tr class="${classNames('invoice-list__row', status === 'overdue' && 'invoice-list__row--late')}" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${status}">` +
    `<td data-col="number"><a class="invoice-list__link" href="${escapeHtml(invoiceHref(invoice.id))}">${escapeHtml(invoice.number)}</a></td>` +
    `<td data-col="customer">${escapeHtml(invoice.customer)}</td>` +
    `<td class="invoice-list__due" data-col="due">${formatDay(invoice.dueOn)}${noteHtml}</td>` +
    `<td data-col="status">${badge({ tone: view.tone, label: view.label })}</td>` +
    `<td class="invoice-list__amount" data-col="amount">${formatMoney(invoice.totalMinor, invoice.currency)}</td>` +
    '</tr>'
  );
}

/** Returns the HTML of the table of rows. */
function renderTable(rows, today) {
  return [
    '<table class="invoice-list__table">',
    '<thead><tr>',
    '<th data-col="number">Invoice</th>',
    '<th data-col="customer">Customer</th>',
    '<th data-col="due">Due</th>',
    '<th data-col="status">Status</th>',
    '<th class="invoice-list__amount" data-col="amount">Amount</th>',
    '</tr></thead>',
    `<tbody>${rows.map((invoice) => renderRow(invoice, today)).join('')}</tbody>`,
    '</table>',
  ].join('');
}

/** Returns the HTML of the invoice list: the filter chips, and the table or the empty state. */
export function renderInvoiceList(invoices, options = {}) {
  const filter = normalizeFilter(options.filter);
  const today = options.today;
  const chips = FILTERS.map((entry) => chip({ label: entry.label, href: filterHref(entry.id), selected: entry.id === filter }));
  const rows = sortInvoices(invoices.filter((invoice) => matchesFilter(invoice, filter, today)));
  const body =
    rows.length === 0
      ? `<div data-state="empty">${emptyState({ title: 'No invoices', body: 'No invoice has this status.' })}</div>`
      : renderTable(rows, today);
  return `<div class="invoice-list" data-region="invoices"><div class="invoice-list__filters" data-region="invoice-filters">${chips.join('')}</div>${body}</div>`;
}
