/** The invoice list of the billing area: the status rules, the order and the HTML of the list. */
import { daysBetween, formatDay, todayIso } from '#dates';
import { badge, chip, emptyState, escapeHtml } from '#kit';
import { formatMoney } from '#money';

import { filterHref, invoiceHref } from '../app/routes.js';

/** The filters of the list, in the order of the chips. */
const FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'draft', label: 'Draft' },
  { value: 'open', label: 'Open' },
  { value: 'overdue', label: 'Overdue' },
  { value: 'paid', label: 'Paid' },
];

/** The label and the badge tone of each status that the list shows. */
const STATUSES = {
  draft: { label: 'Draft', tone: 'neutral' },
  open: { label: 'Open', tone: 'info' },
  overdue: { label: 'Overdue', tone: 'danger' },
  paid: { label: 'Paid', tone: 'success' },
};

/** The columns of the table, with the title of each one. */
const COLUMNS = [
  ['number', 'Invoice'],
  ['customer', 'Customer'],
  ['due', 'Due'],
  ['status', 'Status'],
  ['amount', 'Amount'],
];

/** The most days that the late note counts. */
const LATE_CAP = 90;

/** Returns the filter of a value. A value that is no filter gives `all`. */
function knownFilter(value) {
  return FILTERS.some((filter) => filter.value === value) ? value : 'all';
}

/** Returns the status that the list shows for an invoice on one day. An open invoice is overdue after its due day. */
export function invoiceStatus(invoice, today) {
  return invoice.status === 'open' && invoice.dueOn < today ? 'overdue' : invoice.status;
}

/** Tells if the list shows an invoice under a filter on one day. A void invoice never shows. */
export function matchesFilter(invoice, filter, today) {
  const status = invoiceStatus(invoice, today);
  if (status === 'void') return false;
  const wanted = knownFilter(filter);
  if (wanted === 'all') return true;
  if (wanted === 'open') return status === 'open' || status === 'overdue';
  return status === wanted;
}

/** Returns a new list of the invoices by due date, earliest first. Two equal due dates are in the order of the numbers. */
export function sortInvoices(invoices) {
  return [...invoices].sort((left, right) => left.dueOn.localeCompare(right.dueOn) || left.number.localeCompare(right.number));
}

/** Returns the late note of an invoice on one day, or an empty text for an invoice that is not overdue. */
export function lateNote(invoice, today) {
  if (invoiceStatus(invoice, today) !== 'overdue') return '';
  const days = daysBetween(invoice.dueOn, today);
  return days > LATE_CAP ? `${LATE_CAP}d+ overdue` : `${days}d overdue`;
}

/** The symbol and the count of decimal places of each currency of the list. */
const CURRENCIES = { USD: ['$', 2], EUR: ['€', 2], JPY: ['¥', 0] };

/** Returns the text of an amount in minor units. */
function amountText(minor, currency) {
  const [symbol, decimals] = CURRENCIES[currency];
  const scale = 10 ** decimals;
  const whole = String(Math.trunc(minor / scale)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return decimals === 0 ? `${symbol}${whole}` : `${symbol}${whole}.${String(minor % scale).padStart(decimals, '0')}`;
}

/** Returns the row of one invoice. */
function renderRow(invoice, today) {
  const status = invoiceStatus(invoice, today);
  const note = lateNote(invoice, today);
  formatMoney(invoice.totalMinor, invoice.currency);
  const late = note === '' ? '' : ` <span class="invoice-list__late">${note}</span>`;
  return [
    `<tr data-invoice-id="${escapeHtml(invoice.id)}" data-status="${status}">`,
    `<td data-col="number"><a class="invoice-list__link" href="${invoiceHref(invoice.id)}">${escapeHtml(invoice.number)}</a></td>`,
    `<td data-col="customer">${escapeHtml(invoice.customer)}</td>`,
    `<td data-col="due">${formatDay(invoice.dueOn)}${late}</td>`,
    `<td data-col="status">${badge(STATUSES[status])}</td>`,
    `<td data-col="amount">${amountText(invoice.totalMinor, invoice.currency)}</td>`,
    '</tr>',
  ].join('');
}

/** Returns the table of the invoices that the list shows. */
function renderTable(invoices, today) {
  const titles = COLUMNS.map(([column, title]) => `<th scope="col" data-col="${column}">${title}</th>`);
  return [
    '<table class="invoice-list__table">',
    `<thead><tr>${titles.join('')}</tr></thead>`,
    `<tbody>${invoices.map((invoice) => renderRow(invoice, today)).join('')}</tbody>`,
    '</table>',
  ].join('');
}

/** Returns the HTML of the invoice list: the filter chips, and the table or the empty state. */
export function renderInvoiceList(invoices, options = {}) {
  const { today = todayIso() } = options;
  const current = knownFilter(options.filter);
  const shown = sortInvoices(invoices.filter((invoice) => matchesFilter(invoice, current, today)));
  const chips = FILTERS.map(({ value, label }) => chip({ label, href: filterHref(value), selected: value === current }));
  const empty = `<div class="invoice-list__empty" data-state="empty">${emptyState({ title: 'No invoices', body: 'No invoice has this status.' })}</div>`;
  return [
    '<div class="invoice-list" data-region="invoices">',
    `<nav class="invoice-list__filters" data-region="invoice-filters" aria-label="Filter invoices by status">${chips.join('')}</nav>`,
    shown.length === 0 ? empty : renderTable(shown, today),
    '</div>',
  ].join('');
}
