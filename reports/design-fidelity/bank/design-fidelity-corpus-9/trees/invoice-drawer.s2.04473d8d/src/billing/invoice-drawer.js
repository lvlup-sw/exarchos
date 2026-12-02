/** The invoice drawer of the billing area: the totals rules and the HTML of the drawer. */
import { todayIso, formatDay } from '#dates';
import { banner, button, drawer, escapeHtml } from '#kit';
import { formatMoney, percentOf, sumMinor } from '#money';

import { filterHref } from '../app/routes.js';
import { getInvoice } from '../services/billing.js';

import { invoiceStatus, lateNote } from './invoice-list.js';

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
function lineMinor(line) {
  return line.quantity * line.unitMinor;
}

/** Returns the five amounts of the totals block of an invoice. */
export function invoiceTotals(invoice) {
  const subtotalMinor = sumMinor(invoice.lines.map(lineMinor));
  const taxMinor = percentOf(subtotalMinor, invoice.taxRateBps);
  const totalMinor = subtotalMinor + taxMinor;
  const paidMinor = sumMinor(invoice.payments.map((payment) => payment.amountMinor));
  return { subtotalMinor, taxMinor, totalMinor, paidMinor, balanceMinor: totalMinor - paidMinor };
}

/** Tells if the Record payment button of an invoice is enabled. */
export function canRecordPayment(invoice) {
  return invoice.status === 'open' && invoiceTotals(invoice).balanceMinor > 0;
}

/** Returns the label of the tax row for a rate in basis points. The rate has no zero at its end. */
export function taxLabel(rateBps) {
  return `Tax (${Number((rateBps / 100).toFixed(2))}%)`;
}

/** Returns the customer, the issue date and the due date. */
function renderDetails(invoice) {
  const field = (name, term, value) => `<div><dt>${term}</dt><dd data-field="${name}">${value}</dd></div>`;
  return [
    '<dl class="invoice-drawer__details">',
    field('customer', 'Customer', escapeHtml(invoice.customer)),
    field('issued', 'Issued', formatDay(invoice.issuedOn)),
    field('due', 'Due', formatDay(invoice.dueOn)),
    '</dl>',
  ].join('');
}

/** Returns the line table of an invoice. */
function renderLines(invoice) {
  const cell = (tag, key, right, content) => `<${tag} data-col="${key}"${right ? ' class="invoice-drawer__num"' : ''}>${content}</${tag}>`;
  const head = LINE_COLUMNS.map(([key, title, right]) => cell('th', key, right, title)).join('');
  const rows = invoice.lines.map((line) => {
    const values = {
      description: escapeHtml(line.description),
      quantity: String(line.quantity),
      unit: formatMoney(line.unitMinor, invoice.currency),
      'line-total': formatMoney(lineMinor(line), invoice.currency),
    };
    return `<tr>${LINE_COLUMNS.map(([key, , right]) => cell('td', key, right, values[key])).join('')}</tr>`;
  });
  return [
    '<table class="invoice-drawer__lines" data-region="invoice-lines">',
    `<thead><tr>${head}</tr></thead>`,
    `<tbody>${rows.join('')}</tbody>`,
    '</table>',
  ].join('');
}

/** Returns the totals block of an invoice. */
function renderTotals(invoice) {
  const totals = invoiceTotals(invoice);
  const money = (minor) => formatMoney(minor, invoice.currency);
  const row = (key, term, amount, extra = '') => `<div data-total="${key}"${extra}><dt>${term}</dt><dd>${amount}</dd></div>`;
  const owes = totals.balanceMinor > 0 ? ' class="invoice-drawer__balance invoice-drawer__balance--owed"' : ' class="invoice-drawer__balance"';
  return [
    '<dl class="invoice-drawer__totals">',
    row('subtotal', 'Subtotal', money(totals.subtotalMinor)),
    row('tax', taxLabel(invoice.taxRateBps), money(totals.taxMinor)),
    row('total', 'Total', money(totals.totalMinor)),
    row('paid', 'Paid', money(totals.paidMinor)),
    row('balance', 'Balance due', money(totals.balanceMinor), owes),
    '</dl>',
  ].join('');
}

/** Returns the HTML of the drawer of one invoice. */
export function renderInvoiceDrawer(invoiceId, options = {}) {
  const { today = todayIso(), filter = 'all' } = options;
  const closeHref = filterHref(filter);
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
    `<div class="invoice-drawer__content" data-region="invoice-detail" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${status}">`,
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
