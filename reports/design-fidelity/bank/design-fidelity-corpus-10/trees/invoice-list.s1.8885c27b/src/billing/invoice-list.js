/** The invoice list of the billing area: status, filters, order, late note and HTML. */
import { daysBetween, formatDay } from '#dates';
import { badge, chip, emptyState, escapeHtml } from '#kit';
import { formatMoney } from '#money';

import { filterHref, invoiceHref } from '../app/routes.js';

/** The filters of the list, in the order of the chips, with their labels. */
const FILTERS = [
  ['all', 'All'],
  ['draft', 'Draft'],
  ['open', 'Open'],
  ['overdue', 'Overdue'],
  ['paid', 'Paid'],
];

/** The label and the badge tone of each status. */
const STATUS_VIEW = {
  draft: { label: 'Draft', tone: 'neutral' },
  open: { label: 'Open', tone: 'info' },
  overdue: { label: 'Overdue', tone: 'danger' },
  paid: { label: 'Paid', tone: 'success' },
};

/** The count of late days above which the note shows a plus sign. */
const LATE_NOTE_CAP = 90;

/** Returns a known filter. A missing or unknown filter gives `all`. */
function normalizeFilter(filter) {
  return FILTERS.some(([name]) => name === filter) ? filter : 'all';
}

/** Returns the status that the list shows for an invoice on one day. Overdue starts the day after the due day. */
export function invoiceStatus(invoice, today) {
  if (invoice.status === 'open' && daysBetween(invoice.dueOn, today) > 0) return 'overdue';
  return invoice.status;
}

/** Tells if the list shows an invoice under a filter on one day. A void invoice shows under no filter. */
export function matchesFilter(invoice, filter, today) {
  const status = invoiceStatus(invoice, today);
  if (status === 'void') return false;
  const name = normalizeFilter(filter);
  if (name === 'all') return true;
  if (name === 'open') return status === 'open' || status === 'overdue';
  return status === name;
}

/** Returns a new list of the invoices in the order of the list: due day, then invoice number. */
export function sortInvoices(invoices) {
  return [...invoices].sort(
    (left, right) =>
      left.dueOn.localeCompare(right.dueOn) ||
      left.number.localeCompare(right.number, 'en', { numeric: true }),
  );
}

/** Returns the late note of an invoice on one day, or an empty text. */
export function lateNote(invoice, today) {
  if (invoiceStatus(invoice, today) !== 'overdue') return '';
  const days = daysBetween(invoice.dueOn, today);
  return days > LATE_NOTE_CAP ? `${LATE_NOTE_CAP}d+ overdue` : `${days}d overdue`;
}

/** Returns the filter bar. */
function renderFilters(current) {
  const chips = FILTERS.map(([name, label]) => chip({ label, href: filterHref(name), selected: name === current }));
  return `<div class="invoice-list__filters" data-region="invoice-filters">${chips.join('')}</div>`;
}

/** Returns the HTML of one row. */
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
    `<td class="invoice-list__cell invoice-list__amount" data-col="amount">${formatMoney(invoice.totalMinor, invoice.currency)}</td>`,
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
  ]
    .map(([col, label]) => {
      const extra = col === 'amount' ? ' invoice-list__amount' : '';
      return `<th class="invoice-list__head${extra}" data-col="${col}">${label}</th>`;
    })
    .join('');
  return [
    '<table class="invoice-list__table">',
    `<thead><tr>${head}</tr></thead>`,
    `<tbody>${rows.map((invoice) => renderRow(invoice, today)).join('')}</tbody>`,
    '</table>',
  ].join('');
}

/** Returns the HTML of the invoice list: the filter chips, and the table or the empty state. */
export function renderInvoiceList(invoices, options = {}) {
  const { today, filter } = options;
  const current = normalizeFilter(filter);
  const rows = sortInvoices(invoices.filter((invoice) => matchesFilter(invoice, current, today)));
  const body =
    rows.length === 0
      ? `<div class="invoice-list__empty" data-state="empty">${emptyState({ title: 'No invoices', body: 'No invoice has this status.' })}</div>`
      : renderTable(rows, today);
  return `<div class="invoice-list" data-region="invoices">${renderFilters(current)}${body}</div>`;
}
