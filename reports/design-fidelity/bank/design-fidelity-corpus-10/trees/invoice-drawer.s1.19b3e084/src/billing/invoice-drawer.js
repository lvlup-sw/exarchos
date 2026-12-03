/** The invoice drawer of the billing area: the totals, the rules of the footer and the HTML of the drawer. */
import { formatDay, todayIso } from '#dates';
import { banner, button, drawer, escapeHtml } from '#kit';
import { formatMoney, percentOf, sumMinor } from '#money';

import { filterHref } from '../app/routes.js';
import { classNames } from '../lib/html.js';
import { getInvoice } from '../services/billing.js';

import { invoiceStatus, lateNote } from './invoice-list.js';

/** The id of the drawer element. */
const DRAWER_ID = 'invoice-drawer';

/** The columns of the line table. `right` marks the columns that align to the right. */
const LINE_COLUMNS = [
  { col: 'description', title: 'Item', right: false },
  { col: 'quantity', title: 'Qty', right: true },
  { col: 'unit', title: 'Unit price', right: true },
  { col: 'line-total', title: 'Total', right: true },
];

/** Returns the total of one line of an invoice. */
function lineTotal(line) {
  return line.quantity * line.unitMinor;
}

/** Returns the five amounts of the totals block of an invoice. The tax is taken one time on the subtotal. */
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

/** Returns the label of the tax row for a rate in basis points. */
export function taxLabel(rateBps) {
  return `Tax (${Number((rateBps / 100).toFixed(2))}%)`;
}

/** Returns the block of the customer, the issue date and the due date. */
function renderDetails(invoice) {
  const entry = (title, field, value) => `<div><dt>${title}</dt><dd data-field="${field}">${escapeHtml(value)}</dd></div>`;
  return [
    '<dl class="invoice-drawer__details">',
    entry('Customer', 'customer', invoice.customer),
    entry('Issued', 'issued', formatDay(invoice.issuedOn)),
    entry('Due', 'due', formatDay(invoice.dueOn)),
    '</dl>',
  ].join('');
}

/** Returns the table of the lines of an invoice. */
function renderLines(invoice) {
  const cell = (tag, column, content) => `<${tag} data-col="${column.col}">${content}</${tag}>`;
  const head = LINE_COLUMNS.map((column) => cell('th', column, column.title));
  const rows = invoice.lines.map((line) => {
    const values = [
      escapeHtml(line.description),
      String(line.quantity),
      formatMoney(line.unitMinor, invoice.currency),
      formatMoney(lineTotal(line), invoice.currency),
    ];
    return `<tr>${LINE_COLUMNS.map((column, index) => cell('td', column, values[index])).join('')}</tr>`;
  });
  return [
    '<table class="invoice-drawer__lines" data-region="invoice-lines">',
    `<thead><tr>${head.join('')}</tr></thead>`,
    `<tbody>${rows.join('')}</tbody>`,
    '</table>',
  ].join('');
}

/** Returns the block of the totals. Only an overdue invoice has the balance amount in the danger colour. */
function renderTotals(invoice, status) {
  const totals = invoiceTotals(invoice);
  const money = (minor) => formatMoney(minor, invoice.currency);
  const row = (key, title, amount, className = '', amountClass = '') =>
    `<div${className === '' ? '' : ` class="${className}"`} data-total="${key}"><dt>${title}</dt><dd${amountClass === '' ? '' : ` class="${amountClass}"`}>${money(amount)}</dd></div>`;
  return [
    '<dl class="invoice-drawer__totals">',
    row('subtotal', 'Subtotal', totals.subtotalMinor),
    row('tax', taxLabel(invoice.taxRateBps), totals.taxMinor),
    row('total', 'Total', totals.totalMinor),
    row('paid', 'Paid', totals.paidMinor),
    row('balance', 'Balance due', totals.balanceMinor, 'invoice-drawer__balance', classNames(status === 'overdue' && 'invoice-drawer__due')),
    '</dl>',
  ].join('');
}

/** Returns the footer buttons of an invoice. */
function renderFooter(invoice) {
  return [
    button({ label: 'Download PDF', variant: 'secondary' }),
    button({ label: 'Record payment', variant: 'primary', disabled: !canRecordPayment(invoice) }),
  ].join('');
}

/** Returns the HTML of the drawer of one invoice. */
export function renderInvoiceDrawer(invoiceId, options = {}) {
  const { today = todayIso(), filter = 'all' } = options;
  const closeHref = filterHref(filter);
  const invoice = getInvoice(invoiceId);
  if (invoice === null) {
    const body = '<p class="invoice-drawer__missing" data-state="not-found">This invoice does not exist.</p>';
    return drawer({ id: DRAWER_ID, title: 'Invoice not found', body, closeHref });
  }
  const status = invoiceStatus(invoice, today);
  const note = lateNote(invoice, today);
  const body = [
    `<div class="invoice-drawer__content" data-region="invoice-detail" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${status}">`,
    note === '' ? '' : banner({ tone: 'danger', text: note }),
    renderDetails(invoice),
    renderLines(invoice),
    renderTotals(invoice, status),
    '</div>',
  ].join('');
  return drawer({ id: DRAWER_ID, title: `Invoice ${invoice.number}`, body, footer: renderFooter(invoice), closeHref });
}
