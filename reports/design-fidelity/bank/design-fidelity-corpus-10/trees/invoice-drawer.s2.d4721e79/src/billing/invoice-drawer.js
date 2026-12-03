/** The invoice drawer of the billing area: the totals of an invoice and the HTML of the drawer. */
import { formatDay, todayIso } from '#dates';
import { banner, button, drawer, escapeHtml } from '#kit';
import { formatMoney, percentOf, sumMinor } from '#money';

import { filterHref } from '../app/routes.js';
import { getInvoice } from '../services/billing.js';

import { invoiceStatus, knownFilter, lateNote } from './invoice-list.js';

/** The id of the drawer element. */
const DRAWER_ID = 'invoice-drawer';

/** The columns of the line table, with the hook and the title of each one. */
const LINE_COLUMNS = [
  ['description', 'Item'],
  ['quantity', 'Qty'],
  ['unit', 'Unit price'],
  ['line-total', 'Total'],
];

/** Returns the amount of one line in minor units. */
function lineTotal(line) {
  return line.quantity * line.unitMinor;
}

/** Returns the five amounts of the totals block of an invoice. The balance is never below 0. */
export function invoiceTotals(invoice) {
  const subtotalMinor = sumMinor(invoice.lines.map(lineTotal));
  const taxMinor = percentOf(subtotalMinor, invoice.taxRateBps);
  const totalMinor = subtotalMinor + taxMinor;
  const paidMinor = invoice.paidMinor;
  const balanceMinor = Math.max(0, totalMinor - paidMinor);
  return { subtotalMinor, taxMinor, totalMinor, paidMinor, balanceMinor };
}

/** Tells if the Record payment button of an invoice is enabled. Only an open invoice with a balance above 0 takes a payment. */
export function canRecordPayment(invoice) {
  return invoice.status === 'open' && invoiceTotals(invoice).balanceMinor > 0;
}

/** Returns the label of the tax row for a rate in basis points. The rate has two decimal places at most and no zero at its end. */
export function taxLabel(rateBps) {
  const whole = Math.trunc(rateBps / 100);
  const fraction = String(rateBps % 100).padStart(2, '0').replace(/0+$/, '');
  return `Tax (${fraction === '' ? whole : `${whole}.${fraction}`}%)`;
}

/** Returns one term of the details list and its value, with the hook of the value. */
function detail(term, field, value) {
  return `<div><dt>${term}</dt><dd data-field="${field}">${value}</dd></div>`;
}

/** Returns the details list: the customer, the issue date and the due date. */
function renderDetails(invoice) {
  return [
    '<dl class="invoice-drawer__details">',
    detail('Customer', 'customer', escapeHtml(invoice.customer)),
    detail('Issued', 'issued', formatDay(invoice.issuedOn)),
    detail('Due', 'due', formatDay(invoice.dueOn)),
    '</dl>',
  ].join('');
}

/** Returns one row of the line table. */
function renderLine(line, currency) {
  const values = [escapeHtml(line.description), String(line.quantity), formatMoney(line.unitMinor, currency), formatMoney(lineTotal(line), currency)];
  const cells = LINE_COLUMNS.map(([column], index) => `<td data-col="${column}">${values[index]}</td>`);
  return `<tr>${cells.join('')}</tr>`;
}

/** Returns the line table of an invoice. */
function renderLines(invoice) {
  const titles = LINE_COLUMNS.map(([column, title]) => `<th scope="col" data-col="${column}">${title}</th>`);
  return [
    '<table class="invoice-drawer__lines" data-region="invoice-lines">',
    `<thead><tr>${titles.join('')}</tr></thead>`,
    `<tbody>${invoice.lines.map((line) => renderLine(line, invoice.currency)).join('')}</tbody>`,
    '</table>',
  ].join('');
}

/** Returns one row of the totals. The amount is the last child of the row. */
function totalRow(key, label, amount, extraClass = '') {
  return `<div class="invoice-drawer__total${extraClass}" data-total="${key}"><dt>${label}</dt><dd>${amount}</dd></div>`;
}

/** Returns the totals of an invoice: the subtotal, the tax, the total, the paid amount and the balance due. */
function renderTotals(invoice) {
  const totals = invoiceTotals(invoice);
  const money = (minor) => formatMoney(minor, invoice.currency);
  return [
    '<dl class="invoice-drawer__totals">',
    totalRow('subtotal', 'Subtotal', money(totals.subtotalMinor)),
    totalRow('tax', taxLabel(invoice.taxRateBps), money(totals.taxMinor)),
    totalRow('total', 'Total', money(totals.totalMinor)),
    totalRow('paid', 'Paid', money(totals.paidMinor)),
    totalRow('balance', 'Balance due', money(totals.balanceMinor), ' invoice-drawer__total--balance'),
    '</dl>',
  ].join('');
}

/** Returns the content of the drawer of one invoice. An overdue invoice gets a banner with its late note above the details. */
function renderDetail(invoice, today) {
  const note = lateNote(invoice, today);
  return [
    `<div class="invoice-drawer" data-region="invoice-detail" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${escapeHtml(invoiceStatus(invoice, today))}">`,
    note === '' ? '' : banner({ tone: 'danger', text: note }),
    renderDetails(invoice),
    renderLines(invoice),
    renderTotals(invoice),
    '</div>',
  ].join('');
}

/** Returns the footer buttons: Download PDF first, then Record payment. */
function renderFooter(invoice) {
  return [
    button({ label: 'Download PDF', variant: 'secondary' }),
    button({ label: 'Record payment', variant: 'primary', disabled: !canRecordPayment(invoice) }),
  ].join('');
}

/**
 * Returns the HTML of the drawer of one invoice. `today` is the day that the drawer reads, and `filter` is the status filter of the list.
 * The Close link goes to the address of that filter. An id of no invoice gives a drawer with a short text and no button.
 */
export function renderInvoiceDrawer(invoiceId, options = {}) {
  const { today = todayIso(), filter = 'all' } = options;
  const closeHref = filterHref(knownFilter(filter));
  const invoice = getInvoice(invoiceId);
  if (invoice === null) {
    const body = '<p class="invoice-drawer__missing" data-state="not-found">This invoice does not exist.</p>';
    return drawer({ id: DRAWER_ID, title: 'Invoice not found', body, closeHref });
  }
  return drawer({ id: DRAWER_ID, title: `Invoice ${invoice.number}`, body: renderDetail(invoice, today), footer: renderFooter(invoice), closeHref });
}
