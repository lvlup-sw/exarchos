/** The invoice drawer of the billing area. It shows the lines and the totals of one invoice. */
import { formatDay, todayIso } from '#dates';
import { banner, button, drawer, escapeHtml } from '#kit';
import { formatMoney, percentOf, sumMinor } from '#money';

import { filterHref } from '../app/routes.js';
import { getInvoice } from '../services/billing.js';

import { invoiceStatus, knownFilter, lateNote } from './invoice-list.js';

/** The id of the drawer element. */
const DRAWER_ID = 'invoice-drawer';

/** The columns of the line table, with the title of each one. */
const LINE_COLUMNS = [
  ['description', 'Item'],
  ['quantity', 'Qty'],
  ['unit', 'Unit price'],
  ['line-total', 'Total'],
];

/** Returns the five amounts of the totals block of an invoice. The balance is never below 0. */
export function invoiceTotals(invoice) {
  const subtotalMinor = sumMinor(invoice.lines.map((line) => line.quantity * line.unitMinor));
  const taxMinor = percentOf(subtotalMinor, invoice.taxRateBps);
  const totalMinor = subtotalMinor + taxMinor;
  const paidMinor = sumMinor(invoice.payments.map((payment) => payment.amountMinor));
  return { subtotalMinor, taxMinor, totalMinor, paidMinor, balanceMinor: Math.max(0, totalMinor - paidMinor) };
}

/** Tells if the Record payment button of an invoice is enabled. */
export function canRecordPayment(invoice) {
  return invoice.status === 'open' && invoiceTotals(invoice).balanceMinor > 0;
}

/** Returns the label of the tax row for a rate in basis points. The rate has no zero at its end. */
export function taxLabel(rateBps) {
  const rate = (rateBps / 100).toFixed(2).replace(/\.?0+$/, '');
  return `Tax (${rate}%)`;
}

/** Returns one row of the totals. The amount is the last child of the row. */
function totalRow(name, label, amount) {
  return `<div data-total="${name}"><dt>${escapeHtml(label)}</dt><dd>${amount}</dd></div>`;
}

/** Returns the block of the customer and the two dates. */
function renderDetails(invoice) {
  const field = (name, label, value) => `<div><dt>${label}</dt><dd data-field="${name}">${escapeHtml(value)}</dd></div>`;
  return [
    '<dl class="invoice-detail__meta">',
    field('customer', 'Customer', invoice.customer),
    field('issued', 'Issued', formatDay(invoice.issuedOn)),
    field('due', 'Due', formatDay(invoice.dueOn)),
    '</dl>',
  ].join('');
}

/** Returns the table of the lines of an invoice. */
function renderLines(invoice) {
  const money = (minor) => formatMoney(minor, invoice.currency);
  const heads = LINE_COLUMNS.map(([column, title]) => `<th scope="col" data-col="${column}">${title}</th>`).join('');
  const rows = invoice.lines.map((line) => [
    '<tr>',
    `<td data-col="description">${escapeHtml(line.description)}</td>`,
    `<td data-col="quantity">${line.quantity}</td>`,
    `<td data-col="unit">${money(line.unitMinor)}</td>`,
    `<td data-col="line-total">${money(line.quantity * line.unitMinor)}</td>`,
    '</tr>',
  ].join(''));
  return `<table class="invoice-detail__lines" data-region="invoice-lines"><thead><tr>${heads}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
}

/** Returns the rows of the totals of an invoice. */
function renderTotals(invoice) {
  const money = (minor) => formatMoney(minor, invoice.currency);
  const totals = invoiceTotals(invoice);
  return [
    '<dl class="invoice-detail__totals">',
    totalRow('subtotal', 'Subtotal', money(totals.subtotalMinor)),
    totalRow('tax', taxLabel(invoice.taxRateBps), money(totals.taxMinor)),
    totalRow('total', 'Total', money(totals.totalMinor)),
    totalRow('paid', 'Paid', money(totals.paidMinor)),
    totalRow('balance', 'Balance due', money(totals.balanceMinor)),
    '</dl>',
  ].join('');
}

/** Returns the drawer of an id of no invoice. */
function renderNotFound(filter) {
  const body = '<p class="invoice-detail__empty" data-state="not-found">This invoice does not exist.</p>';
  return drawer({ id: DRAWER_ID, title: 'Invoice not found', body, closeHref: filterHref(filter) });
}

/** Returns the HTML of the drawer of one invoice. A void invoice reads as not found, as the list never shows it. */
export function renderInvoiceDrawer(invoiceId, options = {}) {
  const { today = todayIso() } = options;
  const filter = knownFilter(options.filter);
  const invoice = getInvoice(invoiceId);
  if (invoice === null || invoice.status === 'void') return renderNotFound(filter);
  const status = invoiceStatus(invoice, today);
  const note = lateNote(invoice, today);
  const body = [
    `<div class="invoice-detail" data-region="invoice-detail" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${status}">`,
    note === '' ? '' : banner({ tone: 'danger', text: note }),
    renderDetails(invoice),
    renderLines(invoice),
    renderTotals(invoice),
    '</div>',
  ].join('');
  const footer = [
    button({ label: 'Download PDF', variant: 'secondary' }),
    button({ label: 'Record payment', variant: 'primary', disabled: !canRecordPayment(invoice) }),
  ].join('');
  return drawer({ id: DRAWER_ID, title: `Invoice ${invoice.number}`, body, footer, closeHref: filterHref(filter) });
}
