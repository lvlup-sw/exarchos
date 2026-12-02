/** The invoice drawer of the billing area: the totals rules and the HTML of the drawer. */
import { todayIso, formatDay } from '#dates';
import { banner, button, drawer, escapeHtml } from '#kit';
import { formatMoney, percentOf, sumMinor } from '#money';

import { filterHref } from '../app/routes.js';
import { getInvoice } from '../services/billing.js';

import { invoiceStatus, knownFilter, lateNote } from './invoice-list.js';

/** The id of the drawer element. */
const DRAWER_ID = 'invoice-drawer';

/** The columns of the line table: the key, the title and if the column aligns to the right. */
const LINE_COLUMNS = [
  ['description', 'Item', false],
  ['quantity', 'Qty', true],
  ['unit', 'Unit price', true],
  ['line-total', 'Total', true],
];

/** Returns the total of one line in minor units. */
function lineTotal(line) {
  return line.quantity * line.unitMinor;
}

/** Returns the five amounts of the totals block of an invoice. */
export function invoiceTotals(invoice) {
  const subtotalMinor = sumMinor(invoice.lines.map(lineTotal));
  const taxMinor = percentOf(subtotalMinor, invoice.taxRateBps);
  const totalMinor = subtotalMinor + taxMinor;
  const paidMinor = sumMinor(invoice.payments.map((payment) => payment.amountMinor));
  return { subtotalMinor, taxMinor, totalMinor, paidMinor, balanceMinor: totalMinor - paidMinor };
}

/** Tells if the Record payment button of an invoice is enabled. */
export function canRecordPayment(invoice) {
  return invoice.status === 'open' && invoiceTotals(invoice).balanceMinor > 0;
}

/** Returns the label of the tax row for a rate in basis points. */
export function taxLabel(rateBps) {
  const percent = (rateBps / 100).toFixed(2).replace(/\.?0+$/, '');
  return `Tax (${percent}%)`;
}

/** Returns the cell tag of a column. */
function cell(tag, column, right, content) {
  const align = right ? ' class="invoice-drawer__num"' : '';
  return `<${tag}${tag === 'th' ? ' scope="col"' : ''} data-col="${column}"${align}>${content}</${tag}>`;
}

/** Returns the line table of an invoice. */
function renderLines(invoice) {
  const head = LINE_COLUMNS.map(([column, title, right]) => cell('th', column, right, title));
  const rows = invoice.lines.map((line) => {
    const values = {
      description: escapeHtml(line.description),
      quantity: String(line.quantity),
      unit: formatMoney(line.unitMinor, invoice.currency),
      'line-total': formatMoney(lineTotal(line), invoice.currency),
    };
    return `<tr>${LINE_COLUMNS.map(([column, , right]) => cell('td', column, right, values[column])).join('')}</tr>`;
  });
  return [
    '<table class="invoice-drawer__lines" data-region="invoice-lines">',
    `<thead><tr>${head.join('')}</tr></thead>`,
    `<tbody>${rows.join('')}</tbody>`,
    '</table>',
  ].join('');
}

/** Returns the totals block of an invoice. */
function renderTotals(invoice, status) {
  const totals = invoiceTotals(invoice);
  const money = (minor) => formatMoney(minor, invoice.currency);
  const row = (key, label, amount, className = '') =>
    `<div data-total="${key}"${className === '' ? '' : ` class="${className}"`}><dt>${label}</dt><dd>${amount}</dd></div>`;
  const due = status === 'overdue' ? ' class="invoice-drawer__due"' : '';
  return [
    '<dl class="invoice-drawer__totals">',
    row('subtotal', 'Subtotal', money(totals.subtotalMinor)),
    row('tax', taxLabel(invoice.taxRateBps), money(totals.taxMinor)),
    row('total', 'Total', money(totals.totalMinor)),
    row('paid', 'Paid', money(totals.paidMinor)),
    row('balance', 'Balance due', `<span${due}>${money(totals.balanceMinor)}</span>`, 'invoice-drawer__balance'),
    '</dl>',
  ].join('');
}

/** Returns the details block with the customer and the two dates. */
function renderDetails(invoice) {
  const item = (field, label, value) => `<div><dt>${label}</dt><dd data-field="${field}">${value}</dd></div>`;
  return [
    '<dl class="invoice-drawer__meta">',
    item('customer', 'Customer', escapeHtml(invoice.customer)),
    item('issued', 'Issued', formatDay(invoice.issuedOn)),
    item('due', 'Due', formatDay(invoice.dueOn)),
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
      id: DRAWER_ID,
      title: 'Invoice not found',
      body: '<p class="invoice-drawer__missing" data-state="not-found">This invoice does not exist.</p>',
      closeHref,
    });
  }
  const status = invoiceStatus(invoice, today);
  const note = lateNote(invoice, today);
  const body = [
    `<div class="invoice-drawer" data-region="invoice-detail" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${status}">`,
    note === '' ? '' : banner({ tone: 'danger', text: note }),
    renderDetails(invoice),
    renderLines(invoice),
    renderTotals(invoice, status),
    '</div>',
  ].join('');
  const footer = [
    button({ label: 'Download PDF', variant: 'secondary' }),
    button({ label: 'Record payment', variant: 'primary', disabled: !canRecordPayment(invoice) }),
  ].join('');
  return drawer({ id: DRAWER_ID, title: `Invoice ${invoice.number}`, body, footer, closeHref });
}
