/** The invoice drawer of the billing area: the totals, the tax label and the HTML of the drawer. */
import { formatDay, todayIso } from '#dates';
import { banner, button, drawer, escapeHtml } from '#kit';
import { formatMoney, percentOf, sumMinor } from '#money';

import { filterHref } from '../app/routes.js';
import { getInvoice } from '../services/billing.js';

import { invoiceStatus, lateNote } from './invoice-list.js';

/** The columns of the line table, with the title of each one. */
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

/** Returns the five amounts of the totals block of an invoice. The balance is never below 0. */
export function invoiceTotals(invoice) {
  const subtotalMinor = sumMinor(invoice.lines.map(lineTotal));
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
  return `Tax (${Number((rateBps / 100).toFixed(2))}%)`;
}

/** Returns the row of one amount in the totals block. */
function totalRow(name, label, amount, className = '', amountClass = '') {
  const cls = className === '' ? '' : ` class="${className}"`;
  const ddCls = amountClass === '' ? '' : ` class="${amountClass}"`;
  return `<div${cls} data-total="${name}"><dt>${escapeHtml(label)}</dt><dd${ddCls}>${amount}</dd></div>`;
}

/** Returns the line table of an invoice. */
function renderLines(invoice) {
  const money = (minor) => formatMoney(minor, invoice.currency);
  const heads = LINE_COLUMNS.map(([column, title]) => `<th scope="col" data-col="${column}">${title}</th>`).join('');
  const rows = invoice.lines.map((line) => [
    '<tr>',
    `<td data-col="description">${escapeHtml(line.description)}</td>`,
    `<td data-col="quantity">${line.quantity}</td>`,
    `<td data-col="unit">${money(line.unitMinor)}</td>`,
    `<td data-col="line-total">${money(lineTotal(line))}</td>`,
    '</tr>',
  ].join(''));
  return `<table class="invoice-drawer__lines" data-region="invoice-lines"><thead><tr>${heads}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
}

/** Returns the totals block of an invoice. */
function renderTotals(invoice, status) {
  const totals = invoiceTotals(invoice);
  const money = (minor) => formatMoney(minor, invoice.currency);
  const due = status === 'overdue' ? 'invoice-drawer__due--overdue' : '';
  return [
    '<dl class="invoice-drawer__totals">',
    totalRow('subtotal', 'Subtotal', money(totals.subtotalMinor)),
    totalRow('tax', taxLabel(invoice.taxRateBps), money(totals.taxMinor)),
    totalRow('total', 'Total', money(totals.totalMinor)),
    totalRow('paid', 'Paid', money(totals.paidMinor)),
    totalRow('balance', 'Balance due', money(totals.balanceMinor), 'invoice-drawer__balance', due),
    '</dl>',
  ].join('');
}

/** Returns the details block: the customer, the issue date and the due date. */
function renderMeta(invoice) {
  const entry = (field, title, value) => `<div><dt>${title}</dt><dd data-field="${field}">${value}</dd></div>`;
  return [
    '<dl class="invoice-drawer__meta">',
    entry('customer', 'Customer', escapeHtml(invoice.customer)),
    entry('issued', 'Issued', formatDay(invoice.issuedOn)),
    entry('due', 'Due', formatDay(invoice.dueOn)),
    '</dl>',
  ].join('');
}

/** Returns the HTML of the drawer of one invoice. */
export function renderInvoiceDrawer(invoiceId, options = {}) {
  const { today = todayIso(), filter = 'all' } = options;
  const closeHref = filterHref(filter);
  const invoice = getInvoice(invoiceId);
  if (invoice === null) {
    const body = '<p class="invoice-drawer__missing" data-state="not-found">This invoice does not exist.</p>';
    return `<div class="invoice-drawer">${drawer({ id: 'invoice-drawer', title: 'Invoice not found', body, closeHref })}</div>`;
  }
  const status = invoiceStatus(invoice, today);
  const note = lateNote(invoice, today);
  const content = [
    `<div class="invoice-drawer__content" data-region="invoice-detail" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${status}">`,
    note === '' ? '' : banner({ tone: 'danger', text: note }),
    renderMeta(invoice),
    renderLines(invoice),
    renderTotals(invoice, status),
    '</div>',
  ].join('');
  const footer = [button({ label: 'Download PDF' }), button({ label: 'Record payment', variant: 'primary', disabled: !canRecordPayment(invoice) })].join('');
  return `<div class="invoice-drawer">${drawer({ id: 'invoice-drawer', title: `Invoice ${invoice.number}`, body: content, footer, closeHref })}</div>`;
}
