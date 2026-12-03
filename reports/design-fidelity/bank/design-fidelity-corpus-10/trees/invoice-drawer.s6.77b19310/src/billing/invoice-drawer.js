/** The invoice drawer of the billing area: the amounts, the rules of the footer and the HTML of the drawer. */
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

/** Tells if the Record payment button of an invoice is enabled. An overdue invoice is stored as open. */
export function canRecordPayment(invoice) {
  return invoice.status === 'open' && invoiceTotals(invoice).balanceMinor > 0;
}

/** Returns the label of the tax row for a rate in basis points, with no zero at the end of the rate. */
export function taxLabel(rateBps) {
  return `Tax (${Number((rateBps / 100).toFixed(2))}%)`;
}

/** Returns the banner of an overdue invoice, or an empty text. */
function renderBanner(invoice, today) {
  const note = lateNote(invoice, today);
  return note === '' ? '' : banner({ tone: 'danger', text: note });
}

/** Returns the customer, issue date and due date of an invoice. */
function renderDetails(invoice) {
  const entries = [
    ['customer', 'Customer', escapeHtml(invoice.customer)],
    ['issued', 'Issued', formatDay(invoice.issuedOn)],
    ['due', 'Due', formatDay(invoice.dueOn)],
  ];
  const items = entries.map(([field, title, value]) => `<div><dt>${title}</dt><dd data-field="${field}">${value}</dd></div>`);
  return `<dl class="invoice-drawer__details">${items.join('')}</dl>`;
}

/** Returns the cell of one column of a line. */
function lineCell(column, line, currency) {
  const values = {
    description: escapeHtml(line.description),
    quantity: String(line.quantity),
    unit: formatMoney(line.unitMinor, currency),
    'line-total': formatMoney(line.quantity * line.unitMinor, currency),
  };
  return values[column];
}

/** Returns the line table of an invoice. */
function renderLines(invoice) {
  const head = LINE_COLUMNS.map(([column, title]) => `<th scope="col" data-col="${column}">${title}</th>`).join('');
  const rows = invoice.lines.map((line) => {
    const cells = LINE_COLUMNS.map(([column]) => `<td data-col="${column}">${lineCell(column, line, invoice.currency)}</td>`);
    return `<tr>${cells.join('')}</tr>`;
  });
  return [
    '<table class="invoice-drawer__lines" data-region="invoice-lines">',
    `<thead><tr>${head}</tr></thead>`,
    `<tbody>${rows.join('')}</tbody>`,
    '</table>',
  ].join('');
}

/** Returns the totals block of an invoice. The balance is red only for an overdue invoice. */
function renderTotals(invoice, status) {
  const totals = invoiceTotals(invoice);
  const money = (minor) => formatMoney(minor, invoice.currency);
  const due = status === 'overdue' ? ' class="invoice-drawer__due"' : '';
  return [
    '<dl class="invoice-drawer__totals">',
    `<div data-total="subtotal"><dt>Subtotal</dt><dd>${money(totals.subtotalMinor)}</dd></div>`,
    `<div data-total="tax"><dt>${taxLabel(invoice.taxRateBps)}</dt><dd>${money(totals.taxMinor)}</dd></div>`,
    `<div data-total="total"><dt>Total</dt><dd>${money(totals.totalMinor)}</dd></div>`,
    `<div data-total="paid"><dt>Paid</dt><dd>${money(totals.paidMinor)}</dd></div>`,
    `<div class="invoice-drawer__balance" data-total="balance"><dt>Balance due</dt><dd${due}>${money(totals.balanceMinor)}</dd></div>`,
    '</dl>',
  ].join('');
}

/** Returns the HTML of the drawer of one invoice. An id of no invoice gives the not-found drawer. */
export function renderInvoiceDrawer(invoiceId, options = {}) {
  const { today = todayIso(), filter = 'all' } = options;
  const closeHref = filterHref(filter);
  const invoice = getInvoice(invoiceId);
  if (invoice === null) {
    const body = '<p class="invoice-drawer__missing" data-state="not-found">This invoice does not exist.</p>';
    return drawer({ id: DRAWER_ID, title: 'Invoice not found', body, closeHref });
  }
  const status = invoiceStatus(invoice, today);
  const content = [
    renderBanner(invoice, today),
    renderDetails(invoice),
    renderLines(invoice),
    renderTotals(invoice, status),
  ].join('');
  const body = `<div class="invoice-drawer__content" data-region="invoice-detail" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${status}">${content}</div>`;
  const footer = [
    button({ label: 'Download PDF', variant: 'secondary' }),
    button({ label: 'Record payment', variant: 'primary', disabled: !canRecordPayment(invoice) }),
  ].join('');
  return drawer({ id: DRAWER_ID, title: `Invoice ${invoice.number}`, body, footer, closeHref });
}
