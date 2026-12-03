/** The invoice drawer of the billing area: the totals, the rules of the footer and the HTML. */
import { formatDay, todayIso } from '#dates';
import { banner, button, drawer, escapeHtml } from '#kit';
import { formatMoney, percentOf, sumMinor } from '#money';

import { filterHref } from '../app/routes.js';
import { getInvoice } from '../services/billing.js';

import { invoiceStatus, lateNote } from './invoice-list.js';

/** The id of the drawer element. */
const DRAWER_ID = 'invoice-drawer';

/** The columns of the line table: the key, the title and the side of the text. */
const LINE_COLUMNS = [
  ['description', 'Item', 'left'],
  ['quantity', 'Qty', 'right'],
  ['unit', 'Unit price', 'right'],
  ['line-total', 'Total', 'right'],
];

/** Returns the total of one line in minor units. */
function lineMinor(line) {
  return line.quantity * line.unitMinor;
}

/** Returns the five amounts of the totals block of an invoice. The total is the subtotal plus the tax. The balance is never below 0. */
export function invoiceTotals(invoice) {
  const subtotalMinor = sumMinor(invoice.lines.map(lineMinor));
  const taxMinor = percentOf(subtotalMinor, invoice.taxRateBps);
  const totalMinor = subtotalMinor + taxMinor;
  const paidMinor = sumMinor(invoice.payments.map((payment) => payment.amountMinor));
  return { subtotalMinor, taxMinor, totalMinor, paidMinor, balanceMinor: Math.max(0, totalMinor - paidMinor) };
}

/** Tells if the Record payment button of an invoice is enabled. A stored open invoice is open, also after its due day. */
export function canRecordPayment(invoice) {
  return invoice.status === 'open' && invoiceTotals(invoice).balanceMinor > 0;
}

/** Returns the label of the tax row for a rate in basis points. The rate has two decimal places at most and no zero at its end. */
export function taxLabel(rateBps) {
  const rate = (rateBps / 100).toFixed(2).replace(/\.?0+$/, '');
  return `Tax (${rate}%)`;
}

/** Returns the details of the invoice: the customer, the issue date and the due date. */
function renderDetails(invoice) {
  const item = (term, field, value) => `<div><dt>${term}</dt><dd data-field="${field}">${value}</dd></div>`;
  return [
    '<dl class="invoice-drawer__meta">',
    item('Customer', 'customer', escapeHtml(invoice.customer)),
    item('Issued', 'issued', formatDay(invoice.issuedOn)),
    item('Due', 'due', formatDay(invoice.dueOn)),
    '</dl>',
  ].join('');
}

/** Returns the table of the lines of the invoice. */
function renderLines(invoice) {
  const head = LINE_COLUMNS.map(([column, title, side]) => `<th scope="col" data-col="${column}" data-align="${side}">${title}</th>`);
  const rows = invoice.lines.map((line) => {
    const values = {
      description: escapeHtml(line.description),
      quantity: String(line.quantity),
      unit: formatMoney(line.unitMinor, invoice.currency),
      'line-total': formatMoney(lineMinor(line), invoice.currency),
    };
    const cells = LINE_COLUMNS.map(([column, , side]) => `<td data-col="${column}" data-align="${side}">${values[column]}</td>`);
    return `<tr>${cells.join('')}</tr>`;
  });
  return [
    '<table class="invoice-drawer__lines" data-region="invoice-lines">',
    `<thead><tr>${head.join('')}</tr></thead>`,
    `<tbody>${rows.join('')}</tbody>`,
    '</table>',
  ].join('');
}

/** Returns the totals block of the invoice. The balance due is the last row. */
function renderTotals(invoice, totals) {
  const money = (minor) => formatMoney(minor, invoice.currency);
  const row = (key, label, minor, extra = '') => `<div data-total="${key}"${extra}><dt>${label}</dt><dd>${money(minor)}</dd></div>`;
  return [
    '<dl class="invoice-drawer__totals">',
    row('subtotal', 'Subtotal', totals.subtotalMinor),
    row('tax', taxLabel(invoice.taxRateBps), totals.taxMinor),
    row('total', 'Total', totals.totalMinor),
    row('paid', 'Paid', totals.paidMinor),
    row('balance', 'Balance due', totals.balanceMinor, totals.balanceMinor > 0 ? ' data-owing="true"' : ''),
    '</dl>',
  ].join('');
}

/** Returns the footer buttons of the drawer. */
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
  const invoice = typeof invoiceId === 'string' ? getInvoice(invoiceId) : null;
  if (invoice === null) {
    const body = '<p class="invoice-drawer__missing" data-state="not-found">This invoice does not exist.</p>';
    return drawer({ id: DRAWER_ID, title: 'Invoice not found', body, closeHref });
  }
  const status = invoiceStatus(invoice, today);
  const note = lateNote(invoice, today);
  const body = [
    `<div class="invoice-drawer" data-region="invoice-detail" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${status}">`,
    note === '' ? '' : banner({ tone: 'danger', text: note }),
    renderDetails(invoice),
    renderLines(invoice),
    renderTotals(invoice, invoiceTotals(invoice)),
    '</div>',
  ].join('');
  return drawer({ id: DRAWER_ID, title: `Invoice ${invoice.number}`, body, footer: renderFooter(invoice), closeHref });
}
