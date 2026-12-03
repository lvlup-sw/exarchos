/** The invoice drawer of the billing area: the amounts, the rules and the HTML of the drawer. */
import { formatDay, todayIso } from '#dates';
import { banner, button, drawer, escapeHtml } from '#kit';
import { formatMoney, percentOf, sumMinor } from '#money';

import { filterHref } from '../app/routes.js';
import { getInvoice } from '../services/billing.js';

import { invoiceStatus, knownFilter, lateNote } from './invoice-list.js';

/** Returns the five amounts of the totals block of an invoice. The balance is never below 0. */
export function invoiceTotals(invoice) {
  const subtotalMinor = sumMinor(invoice.lines.map((line) => line.quantity * line.unitMinor));
  const taxMinor = percentOf(subtotalMinor, invoice.taxRateBps);
  const totalMinor = subtotalMinor + taxMinor;
  const paidMinor = invoice.paidMinor;
  return { subtotalMinor, taxMinor, totalMinor, paidMinor, balanceMinor: Math.max(0, totalMinor - paidMinor) };
}

/** Tells if the Record payment button of an invoice is enabled. An overdue invoice is open. */
export function canRecordPayment(invoice) {
  return invoice.status === 'open' && invoiceTotals(invoice).balanceMinor > 0;
}

/** Returns the label of the tax row for a rate in basis points. The rate has no zero at its end. */
export function taxLabel(rateBps) {
  const rate = (rateBps / 100).toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
  return `Tax (${rate}%)`;
}

/** Returns the row of one amount in the totals block. */
function totalRow(key, label, amount, className = '', amountClass = '') {
  const cls = className === '' ? '' : ` class="${className}"`;
  const ddCls = amountClass === '' ? '' : ` class="${amountClass}"`;
  return `<div${cls} data-total="${key}"><dt>${escapeHtml(label)}</dt><dd${ddCls}>${amount}</dd></div>`;
}

/** Returns the details block of an invoice. */
function renderDetails(invoice) {
  const entry = (label, field, value) => `<div><dt>${label}</dt><dd data-field="${field}">${value}</dd></div>`;
  return [
    '<dl class="invoice-drawer__details">',
    entry('Customer', 'customer', escapeHtml(invoice.customer)),
    entry('Issued', 'issued', formatDay(invoice.issuedOn)),
    entry('Due', 'due', formatDay(invoice.dueOn)),
    '</dl>',
  ].join('');
}

/** Returns the table of the lines of an invoice. */
function renderLines(invoice) {
  const money = (minor) => formatMoney(minor, invoice.currency);
  const head = [['description', 'Item'], ['quantity', 'Qty'], ['unit', 'Unit price'], ['line-total', 'Total']]
    .map(([col, title]) => `<th scope="col" data-col="${col}">${title}</th>`);
  const rows = invoice.lines.map((line) => [
    '<tr>',
    `<td data-col="description">${escapeHtml(line.description)}</td>`,
    `<td data-col="quantity">${line.quantity}</td>`,
    `<td data-col="unit">${money(line.unitMinor)}</td>`,
    `<td data-col="line-total">${money(line.quantity * line.unitMinor)}</td>`,
    '</tr>',
  ].join(''));
  return [
    '<table class="invoice-drawer__lines" data-region="invoice-lines">',
    `<thead><tr>${head.join('')}</tr></thead>`,
    `<tbody>${rows.join('')}</tbody>`,
    '</table>',
  ].join('');
}

/** Returns the totals block of an invoice. Only an overdue invoice shows its balance in red. */
function renderTotals(invoice, totals, overdue) {
  const money = (minor) => formatMoney(minor, invoice.currency);
  return [
    '<dl class="invoice-drawer__totals">',
    totalRow('subtotal', 'Subtotal', money(totals.subtotalMinor)),
    totalRow('tax', taxLabel(invoice.taxRateBps), money(totals.taxMinor)),
    totalRow('total', 'Total', money(totals.totalMinor)),
    totalRow('paid', 'Paid', money(totals.paidMinor)),
    totalRow('balance', 'Balance due', money(totals.balanceMinor), 'invoice-drawer__balance', overdue ? 'invoice-drawer__due' : ''),
    '</dl>',
  ].join('');
}

/** Returns the HTML of the drawer of one invoice. */
export function renderInvoiceDrawer(invoiceId, options = {}) {
  const { today = todayIso() } = options;
  const closeHref = filterHref(knownFilter(options.filter));
  const invoice = getInvoice(invoiceId);
  if (invoice === null) {
    return drawer({
      id: 'invoice-drawer',
      title: 'Invoice not found',
      body: '<p class="invoice-drawer__missing" data-state="not-found">This invoice does not exist.</p>',
      closeHref,
    });
  }
  const status = invoiceStatus(invoice, today);
  const overdue = status === 'overdue';
  const totals = invoiceTotals(invoice);
  const body = [
    `<div class="invoice-drawer__content" data-region="invoice-detail" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${status}">`,
    overdue ? banner({ tone: 'danger', text: lateNote(invoice, today) }) : '',
    renderDetails(invoice),
    renderLines(invoice),
    renderTotals(invoice, totals, overdue),
    '</div>',
  ].join('');
  const footer = [
    button({ label: 'Download PDF', variant: 'secondary' }),
    button({ label: 'Record payment', variant: 'primary', disabled: !canRecordPayment(invoice) }),
  ].join('');
  return drawer({ id: 'invoice-drawer', title: `Invoice ${invoice.number}`, body, footer, closeHref });
}
