/** The invoice drawer of the billing area: the amounts, the tax label and the HTML of the drawer. */
import { formatDay } from '#dates';
import { banner, button, drawer, escapeHtml } from '#kit';
import { formatMoney, percentOf, sumMinor } from '#money';

import { drawerHref, filterHref } from '../app/routes.js';
import { getInvoice } from '../services/billing.js';

import { invoiceStatus, lateNote } from './invoice-list.js';

/** The element id of the drawer. */
const DRAWER_ID = 'invoice-drawer';

/** The columns of the line table, with the title of each one. The last three align to the right. */
const LINE_COLUMNS = [
  ['description', 'Item', false],
  ['quantity', 'Qty', true],
  ['unit', 'Unit price', true],
  ['line-total', 'Total', true],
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

/** Returns the label of the tax row for a rate in basis points, without a zero at the end. */
export function taxLabel(rateBps) {
  return `Tax (${String(rateBps / 100)}%)`;
}

/** Returns the table of the lines of an invoice. */
function renderLines(invoice) {
  const cell = (tag, [column, title], text, right) =>
    `<${tag} data-col="${column}"${right ? ' class="invoice-detail__num"' : ''}>${text ?? title}</${tag}>`;
  const head = LINE_COLUMNS.map((column) => cell('th', column, undefined, column[2]));
  const rows = invoice.lines.map((line) => {
    const values = [
      escapeHtml(line.description),
      String(line.quantity),
      formatMoney(line.unitMinor, invoice.currency),
      formatMoney(line.quantity * line.unitMinor, invoice.currency),
    ];
    return `<tr>${LINE_COLUMNS.map((column, index) => cell('td', column, values[index], column[2])).join('')}</tr>`;
  });
  return [
    '<table class="invoice-detail__lines" data-region="invoice-lines">',
    `<thead><tr>${head.join('')}</tr></thead>`,
    `<tbody>${rows.join('')}</tbody>`,
    '</table>',
  ].join('');
}

/** Returns the totals block of an invoice. */
function renderTotals(invoice) {
  const totals = invoiceTotals(invoice);
  const money = (minor) => formatMoney(minor, invoice.currency);
  const row = (key, label, minor, extra = '') =>
    `<div data-total="${key}"${extra}><dt>${label}</dt><dd>${money(minor)}</dd></div>`;
  return [
    '<dl class="invoice-detail__totals">',
    row('subtotal', 'Subtotal', totals.subtotalMinor),
    row('tax', escapeHtml(taxLabel(invoice.taxRateBps)), totals.taxMinor),
    row('total', 'Total', totals.totalMinor),
    row('paid', 'Paid', totals.paidMinor),
    row('balance', 'Balance due', totals.balanceMinor, ' class="invoice-detail__balance"'),
    '</dl>',
  ].join('');
}

/** Returns the customer, issue date and due date of an invoice. */
function renderDetails(invoice) {
  const field = (name, label, value) => `<div><dt>${label}</dt><dd data-field="${name}">${value}</dd></div>`;
  return [
    '<dl class="invoice-detail__meta">',
    field('customer', 'Customer', escapeHtml(invoice.customer)),
    field('issued', 'Issued', formatDay(invoice.issuedOn)),
    field('due', 'Due', formatDay(invoice.dueOn)),
    '</dl>',
  ].join('');
}

/** Returns the HTML of the drawer of one invoice. */
export function renderInvoiceDrawer(invoiceId, options = {}) {
  const { today, filter = 'all' } = options;
  const closeHref = filterHref(filter);
  const invoice = getInvoice(invoiceId);
  if (invoice === null) {
    return drawer({
      id: DRAWER_ID,
      title: 'Invoice not found',
      body: '<p class="invoice-detail__empty" data-state="not-found">This invoice does not exist.</p>',
      closeHref,
    });
  }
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
  return drawer({ id: DRAWER_ID, title: `Invoice ${invoice.number}`, body, footer, closeHref });
}
