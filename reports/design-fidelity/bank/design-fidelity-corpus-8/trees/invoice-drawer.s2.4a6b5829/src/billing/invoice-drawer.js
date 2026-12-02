/** The invoice drawer of the billing area: the amounts, the button rule and the HTML of the drawer. */
import { formatDay, todayIso } from '#dates';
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

/** Returns the five amounts of the totals block of an invoice. The tax is taken once on the sum of the line totals. */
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
  const percent = (rateBps / 100).toFixed(2).replace(/\.?0+$/, '');
  return `Tax (${percent}%)`;
}

/** Returns the details block: the customer, the issue date and the due date. */
function renderDetails(invoice) {
  const entries = [
    ['customer', 'Customer', escapeHtml(invoice.customer)],
    ['issued', 'Issued', formatDay(invoice.issuedOn)],
    ['due', 'Due', formatDay(invoice.dueOn)],
  ];
  const items = entries.map(([field, title, value]) => `<div class="invoice-drawer__entry"><dt>${title}</dt><dd data-field="${field}">${value}</dd></div>`);
  return `<dl class="invoice-drawer__details">${items.join('')}</dl>`;
}

/** Returns the line table of an invoice. */
function renderLines(invoice) {
  const align = (right) => (right ? ' class="invoice-drawer__num"' : '');
  const titles = LINE_COLUMNS.map(([column, title, right]) => `<th scope="col" data-col="${column}"${align(right)}>${title}</th>`);
  const rows = invoice.lines.map((line) => {
    const cells = [
      ['description', escapeHtml(line.description)],
      ['quantity', String(line.quantity)],
      ['unit', formatMoney(line.unitMinor, invoice.currency)],
      ['line-total', formatMoney(line.quantity * line.unitMinor, invoice.currency)],
    ];
    const html = cells.map(([column, value], index) => `<td data-col="${column}"${align(LINE_COLUMNS[index][2])}>${value}</td>`);
    return `<tr>${html.join('')}</tr>`;
  });
  return [
    '<table class="invoice-drawer__lines" data-region="invoice-lines">',
    `<thead><tr>${titles.join('')}</tr></thead>`,
    `<tbody>${rows.join('')}</tbody>`,
    '</table>',
  ].join('');
}

/** Returns the totals block of an invoice. Only an overdue invoice has a red balance due. */
function renderTotals(invoice, status) {
  const totals = invoiceTotals(invoice);
  const money = (minor) => formatMoney(minor, invoice.currency);
  const rows = [
    ['subtotal', 'Subtotal', money(totals.subtotalMinor), ''],
    ['tax', taxLabel(invoice.taxRateBps), money(totals.taxMinor), ''],
    ['total', 'Total', money(totals.totalMinor), ''],
    ['paid', 'Paid', money(totals.paidMinor), ''],
    ['balance', 'Balance due', money(totals.balanceMinor), status === 'overdue' ? ' class="invoice-drawer__due"' : ''],
  ];
  const html = rows.map(([key, title, amount, attributes]) => `<div class="invoice-drawer__total" data-total="${key}"><dt>${title}</dt><dd${attributes}>${amount}</dd></div>`);
  return `<dl class="invoice-drawer__totals">${html.join('')}</dl>`;
}

/** Returns the HTML of the drawer for an id of no invoice. */
function renderNotFound(filter) {
  return drawer({
    id: DRAWER_ID,
    title: 'Invoice not found',
    body: '<p class="invoice-drawer__missing" data-state="not-found">This invoice does not exist.</p>',
    closeHref: filterHref(filter),
  });
}

/** Returns the HTML of the drawer of one invoice. */
export function renderInvoiceDrawer(invoiceId, options = {}) {
  const { today = todayIso(), filter = 'all' } = options;
  const invoice = getInvoice(invoiceId);
  if (invoice === null) return renderNotFound(filter);
  const status = invoiceStatus(invoice, today);
  const note = lateNote(invoice, today);
  const content = [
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
  return drawer({ id: DRAWER_ID, title: `Invoice ${invoice.number}`, body: content, footer, closeHref: filterHref(filter) });
}
