/** The invoice drawer of the billing area: the amounts, the rules and the HTML of the drawer of one invoice. */
import { formatDay, todayIso } from '#dates';
import { banner, button, drawer, escapeHtml } from '#kit';
import { formatMoney, percentOf, sumMinor } from '#money';

import { filterHref } from '../app/routes.js';
import { getInvoice } from '../services/billing.js';

import { invoiceStatus, knownFilter, lateNote } from './invoice-list.js';

/** The id of the drawer element. */
const DRAWER_ID = 'invoice-drawer';

/** The columns of the line table, with the hook and the title of each one. */
const LINE_COLUMNS = [
  ['description', 'Item'],
  ['quantity', 'Qty'],
  ['unit', 'Unit price'],
  ['line-total', 'Total'],
];

/** Returns the total of one line of an invoice. */
function lineTotal(line) {
  return line.quantity * line.unitMinor;
}

/**
 * Returns the five amounts of the totals block of an invoice.
 * The total is the stored total that the billing system charged, as the list and the reminder show it.
 * The balance is the total less the payments, and it is never below 0.
 */
export function invoiceTotals(invoice) {
  const subtotalMinor = sumMinor(invoice.lines.map(lineTotal));
  const taxMinor = percentOf(subtotalMinor, invoice.taxRateBps);
  const totalMinor = invoice.totalMinor;
  const paidMinor = invoice.paidMinor;
  const balanceMinor = Math.max(0, totalMinor - paidMinor);
  return { subtotalMinor, taxMinor, totalMinor, paidMinor, balanceMinor };
}

/** Tells if the Record payment button of an invoice is enabled: only for an open invoice with a balance due above 0. */
export function canRecordPayment(invoice) {
  return invoice.status === 'open' && invoiceTotals(invoice).balanceMinor > 0;
}

/** Returns the label of the tax row for a rate in basis points. The rate has no zero at its end, such as `Tax (8.5%)`. */
export function taxLabel(rateBps) {
  const sign = rateBps < 0 ? '-' : '';
  const absolute = Math.abs(rateBps);
  const whole = Math.trunc(absolute / 100);
  const fraction = String(absolute % 100).padStart(2, '0').replace(/0+$/, '');
  return `Tax (${sign}${whole}${fraction === '' ? '' : `.${fraction}`}%)`;
}

/** Returns one term and its value. The value element carries the `data-field` hook. */
function detail(term, field, value) {
  return `<div class="invoice-drawer__detail"><dt>${term}</dt><dd data-field="${field}">${value}</dd></div>`;
}

/** Returns the customer, the issue date and the due date of an invoice. */
function renderDetails(invoice) {
  return [
    '<dl class="invoice-drawer__details">',
    detail('Customer', 'customer', escapeHtml(invoice.customer)),
    detail('Issued', 'issued', formatDay(invoice.issuedOn)),
    detail('Due', 'due', formatDay(invoice.dueOn)),
    '</dl>',
  ].join('');
}

/** Returns one body row of the line table. */
function renderLine(line, currency) {
  return [
    '<tr>',
    `<td data-col="description">${escapeHtml(line.description)}</td>`,
    `<td data-col="quantity">${escapeHtml(line.quantity)}</td>`,
    `<td data-col="unit">${formatMoney(line.unitMinor, currency)}</td>`,
    `<td data-col="line-total">${formatMoney(lineTotal(line), currency)}</td>`,
    '</tr>',
  ].join('');
}

/** Returns the line table of an invoice. */
function renderLines(invoice) {
  const titles = LINE_COLUMNS.map(([column, title]) => `<th scope="col" data-col="${column}">${title}</th>`);
  return [
    '<table class="invoice-drawer__lines" data-region="invoice-lines">',
    `<thead><tr>${titles.join('')}</tr></thead>`,
    `<tbody>${invoice.lines.map((line) => renderLine(line, invoice.currency)).join('')}</tbody>`,
    '</table>',
  ].join('');
}

/** Returns one row of the totals block. The amount is the last child of the row. */
function totalRow(key, term, amount) {
  return `<div class="invoice-drawer__total" data-total="${key}"><dt>${term}</dt><dd>${amount}</dd></div>`;
}

/** Returns the totals block of an invoice. */
function renderTotals(invoice) {
  const totals = invoiceTotals(invoice);
  const { currency } = invoice;
  return [
    '<dl class="invoice-drawer__totals">',
    totalRow('subtotal', 'Subtotal', formatMoney(totals.subtotalMinor, currency)),
    totalRow('tax', taxLabel(invoice.taxRateBps), formatMoney(totals.taxMinor, currency)),
    totalRow('total', 'Total', formatMoney(totals.totalMinor, currency)),
    totalRow('paid', 'Paid', formatMoney(totals.paidMinor, currency)),
    totalRow('balance', 'Balance due', formatMoney(totals.balanceMinor, currency)),
    '</dl>',
  ].join('');
}

/** Returns the content of the drawer of one invoice on one day. An overdue invoice gets the banner above the details. */
function renderContent(invoice, today) {
  const status = invoiceStatus(invoice, today);
  const note = lateNote(invoice, today);
  return [
    `<div class="invoice-drawer" data-region="invoice-detail" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${escapeHtml(status)}">`,
    note === '' ? '' : banner({ tone: 'danger', text: note }),
    renderDetails(invoice),
    renderLines(invoice),
    renderTotals(invoice),
    '</div>',
  ].join('');
}

/** Returns the footer of the drawer of one invoice: Download PDF first, then Record payment. */
function renderFooter(invoice) {
  return [
    button({ label: 'Download PDF', variant: 'secondary' }),
    button({ label: 'Record payment', variant: 'primary', disabled: !canRecordPayment(invoice) }),
  ].join('');
}

/**
 * Returns the HTML of the drawer of one invoice. `options.today` is the day that the drawer shows,
 * and `options.filter` is the status filter that the Close link keeps. An unknown filter gives `all`.
 * An id of no invoice gives the not-found state, with no table and no button.
 */
export function renderInvoiceDrawer(invoiceId, options = {}) {
  const { today = todayIso() } = options;
  const closeHref = filterHref(knownFilter(options.filter));
  const invoice = getInvoice(invoiceId);
  if (invoice === null) {
    const body = '<p class="invoice-drawer__missing" data-state="not-found">This invoice does not exist.</p>';
    return drawer({ id: DRAWER_ID, title: 'Invoice not found', body, closeHref });
  }
  return drawer({
    id: DRAWER_ID,
    title: `Invoice ${invoice.number}`,
    body: renderContent(invoice, today),
    footer: renderFooter(invoice),
    closeHref,
  });
}
