/** The invoice list of the billing area: the status rules, the order of the rows and the HTML. */
import { daysBetween, formatDay } from '#dates';
import { badge, chip, emptyState, escapeHtml } from '#kit';
import { formatMoney } from '#money';

import { filterHref, invoiceHref } from '../app/routes.js';
import { joinLines } from '../lib/html.js';

/** The filters of the list, in the order of the chips, with the text of each chip. */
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
};

/** The count of days above which the late note stops counting. */
const LATE_CAP = 90;

/** Returns the filter that an option names. A missing or unknown filter gives `all`. */
function knownFilter(filter) {
  return FILTERS.some((entry) => entry.key === filter) ? filter : 'all';
}

/** Returns the status that the list shows for an invoice on one day. */
export function invoiceStatus(invoice, today) {
  if (invoice.status === 'open' && daysBetween(invoice.dueOn, today) > 0) return 'overdue';
  return invoice.status;
}

/** Tells if the list shows an invoice under a filter on one day. A void invoice shows under no filter. */
export function matchesFilter(invoice, filter, today) {
  if (invoice.status === 'void') return false;
  const wanted = knownFilter(filter);
  if (wanted === 'all') return true;
  if (wanted === 'open') return invoice.status === 'open';
  return invoiceStatus(invoice, today) === wanted;
}

/** Returns a new list of the invoices in the order of the list. */
export function sortInvoices(invoices) {
  return [...invoices].sort((left, right) => {
    if (left.dueOn !== right.dueOn) return left.dueOn < right.dueOn ? -1 : 1;
    return left.number.localeCompare(right.number, 'en', { numeric: true });
  });
}

/** Returns the late note of an invoice on one day, or an empty text. */
export function lateNote(invoice, today) {
  if (invoiceStatus(invoice, today) !== 'overdue') return '';
  const days = daysBetween(invoice.dueOn, today);
  return days > LATE_CAP ? `${LATE_CAP}d+ overdue` : `${days}d overdue`;
}

/** Returns the HTML of one row. */
function renderRow(invoice, today) {
  const status = invoiceStatus(invoice, today);
  const note = lateNote(invoice, today);
  const noteHtml = note === '' ? '' : ` <span class="invoice-list__note">${escapeHtml(note)}</span>`;
  return [
    `<tr data-invoice-id="${escapeHtml(invoice.id)}" data-status="${status}">`,
    `<td data-col="number"><a href="${escapeHtml(invoiceHref(invoice.id))}">${escapeHtml(invoice.number)}</a></td>`,
    `<td data-col="customer">${escapeHtml(invoice.customer)}</td>`,
    `<td data-col="due">${escapeHtml(formatDay(invoice.dueOn))}${noteHtml}</td>`,
    `<td data-col="status">${badge(BADGES[status])}</td>`,
    `<td data-col="amount">${escapeHtml(formatMoney(invoice.totalMinor, invoice.currency))}</td>`,
    '</tr>',
  ].join('');
}

/** Returns the HTML of the invoice list: the filter chips, and the table or the empty state. */
export function renderInvoiceList(invoices, options = {}) {
  const { today } = options;
  const filter = knownFilter(options.filter);
  const chips = FILTERS.map((entry) => chip({ label: entry.label, href: filterHref(entry.key), selected: entry.key === filter }));
  const shown = sortInvoices(invoices.filter((invoice) => matchesFilter(invoice, filter, today)));
  const body =
    shown.length === 0
      ? `<div data-state="empty">${emptyState({ title: 'No invoices', body: 'No invoice has this status.' })}</div>`
      : [
          '<table class="invoice-list__table">',
          '<thead><tr>',
          '<th data-col="number">Invoice</th>',
          '<th data-col="customer">Customer</th>',
          '<th data-col="due">Due</th>',
          '<th data-col="status">Status</th>',
          '<th data-col="amount">Amount</th>',
          '</tr></thead>',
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
