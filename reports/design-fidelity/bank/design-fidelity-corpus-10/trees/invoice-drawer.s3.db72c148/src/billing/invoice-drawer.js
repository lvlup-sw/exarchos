/** The invoice drawer of the billing area: the totals of an invoice and the HTML of the drawer. */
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

/** Returns the total of one line in minor units. */
function lineTotal(line) {
  return line.quantity * line.unitMinor;
}

/**
 * Returns the five amounts of the totals block of an invoice. The tax is one share of the sum of
 * the line totals. The total is the subtotal and the tax, so the rows of the block add up.
 * The balance is the total minus the payments. It is 0 for a void invoice and for an invoice
 * with payments above its total.
 */
export function invoiceTotals(invoice) {
  const subtotalMinor = sumMinor(invoice.lines.map(lineTotal));
  const taxMinor = percentOf(subtotalMinor, invoice.taxRateBps);
  const totalMinor = subtotalMinor + taxMinor;
  const paidMinor = invoice.paidMinor;
  const balanceMinor = invoice.status === 'void' ? 0 : Math.max(0, totalMinor - paidMinor);
  return { subtotalMinor, taxMinor, totalMinor, paidMinor, balanceMinor };
}

/** Tells if the Record payment button of an invoice is enabled: an open invoice with a balance due above 0. */
export function canRecordPayment(invoice) {
  return invoice.status === 'open' && invoiceTotals(invoice).balanceMinor > 0;
}

/** Returns the label of the tax row for a rate in basis points, with no zero at the end of the rate, such as `Tax (8.5%)`. */
export function taxLabel(rateBps) {
  const whole = Math.trunc(rateBps / 100);
  const fraction = String(Math.abs(rateBps % 100)).padStart(2, '0').replace(/0+$/, '');
  return `Tax (${whole}${fraction === '' ? '' : `.${fraction}`}%)`;
}

/** Returns one term and its value of the details block. */
function detail(field, term, value) {
  return `<div class="invoice-drawer__detail"><dt>${term}</dt><dd data-field="${field}">${value}</dd></div>`;
}

/** Returns the details block: the customer, the issue date and the due date. */
function renderDetails(invoice) {
  return [
    '<dl class="invoice-drawer__details">',
    detail('customer', 'Customer', escapeHtml(invoice.customer)),
    detail('issued', 'Issued', formatDay(invoice.issuedOn)),
    detail('due', 'Due', formatDay(invoice.dueOn)),
    '</dl>',
  ].join('');
}

/** Returns the row of one line of the line table. */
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
function totalRow(key, term, minor, currency) {
  return `<div class="invoice-drawer__total" data-total="${key}"><dt>${escapeHtml(term)}</dt><dd>${formatMoney(minor, currency)}</dd></div>`;
}

/** Returns the totals block of an invoice. */
function renderTotals(invoice) {
  const totals = invoiceTotals(invoice);
  const { currency } = invoice;
  return [
    '<dl class="invoice-drawer__totals">',
    totalRow('subtotal', 'Subtotal', totals.subtotalMinor, currency),
    totalRow('tax', taxLabel(invoice.taxRateBps), totals.taxMinor, currency),
    totalRow('total', 'Total', totals.totalMinor, currency),
    totalRow('paid', 'Paid', totals.paidMinor, currency),
    totalRow('balance', 'Balance due', totals.balanceMinor, currency),
    '</dl>',
  ].join('');
}

/** Returns the content of the drawer of one invoice on one day. An overdue invoice gets the banner above the details. */
function renderDetail(invoice, today) {
  const note = lateNote(invoice, today);
  return [
    `<div class="invoice-drawer__content" data-region="invoice-detail" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${escapeHtml(invoiceStatus(invoice, today))}">`,
    note === '' ? '' : banner({ tone: 'danger', text: note }),
    renderDetails(invoice),
    renderLines(invoice),
    renderTotals(invoice),
    '</div>',
  ].join('');
}

/** Returns the footer of the drawer: Download PDF, then Record payment. */
function renderFooter(invoice) {
  return [
    button({ label: 'Download PDF', variant: 'secondary' }),
    button({ label: 'Record payment', variant: 'primary', disabled: !canRecordPayment(invoice) }),
  ].join('');
}

/**
 * Returns the HTML of the drawer of one invoice for `options.today` and `options.filter`.
 * The Close link goes to the address of the filter. An id of no invoice gives the not-found drawer.
 */
export function renderInvoiceDrawer(invoiceId, options = {}) {
  const { today = todayIso() } = options;
  const closeHref = filterHref(knownFilter(options.filter));
  const invoice = getInvoice(invoiceId);
  if (invoice === null) {
    return drawer({
      id: DRAWER_ID,
      title: 'Invoice not found',
      body: '<p class="invoice-drawer__missing" data-state="not-found">This invoice does not exist.</p>',
      closeHref,
    });
  }
  return drawer({
    id: DRAWER_ID,
    title: `Invoice ${invoice.number}`,
    body: renderDetail(invoice, today),
    footer: renderFooter(invoice),
    closeHref,
  });
}
