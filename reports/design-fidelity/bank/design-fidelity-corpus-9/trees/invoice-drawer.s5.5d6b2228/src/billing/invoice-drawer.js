/** The invoice drawer of the billing area: the totals of an invoice, its Record payment rule and the HTML of the drawer. */
import { formatDay, todayIso } from '#dates';
import { banner, button, drawer, escapeHtml } from '#kit';
import { formatMoney, percentOf, sumMinor } from '#money';

import { filterHref } from '../app/routes.js';
import { getInvoice } from '../services/billing.js';

import { invoiceStatus, knownFilter, lateNote } from './invoice-list.js';

/** The id of the drawer element. */
const DRAWER_ID = 'invoice-drawer';

/** The count of basis points in one percent. */
const BPS_PER_PERCENT = 100;

/** The rows of the totals block, with the hook of each row and the field of its amount. */
const TOTAL_ROWS = [
  ['subtotal', 'subtotalMinor'],
  ['tax', 'taxMinor'],
  ['total', 'totalMinor'],
  ['paid', 'paidMinor'],
  ['balance', 'balanceMinor'],
];

/** The columns of the line table: the hook, the title and the alignment class of each one. */
const LINE_COLUMNS = [
  ['description', 'Item', ''],
  ['quantity', 'Qty', ' class="invoice-drawer__num"'],
  ['unit', 'Unit price', ' class="invoice-drawer__num"'],
  ['line-total', 'Total', ' class="invoice-drawer__num"'],
];

/** Returns the amount of one line: its quantity times its unit price. */
function lineTotal(line) {
  return line.quantity * line.unitMinor;
}

/**
 * Returns the five amounts of the totals block of an invoice. The tax is one share of the sum of the line totals.
 * The total is the total that the billing system charged. The balance is the rest of that total after the payments, and never below 0.
 */
export function invoiceTotals(invoice) {
  const subtotalMinor = sumMinor(invoice.lines.map(lineTotal));
  const taxMinor = percentOf(subtotalMinor, invoice.taxRateBps);
  const totalMinor = invoice.totalMinor;
  const paidMinor = invoice.paidMinor;
  const balanceMinor = Math.max(0, totalMinor - paidMinor);
  return { subtotalMinor, taxMinor, totalMinor, paidMinor, balanceMinor };
}

/** Tells if the Record payment button of an invoice is enabled. Only an open invoice with a balance due above 0 takes a payment. */
export function canRecordPayment(invoice) {
  return invoice.status === 'open' && invoiceTotals(invoice).balanceMinor > 0;
}

/** Returns the label of the tax row for a rate in basis points, such as `Tax (8.25%)`. The rate has no zero at its end. */
export function taxLabel(rateBps) {
  const whole = Math.trunc(rateBps / BPS_PER_PERCENT);
  const fraction = String(Math.abs(rateBps % BPS_PER_PERCENT)).padStart(2, '0').replace(/0+$/, '');
  return `Tax (${whole}${fraction === '' ? '' : `.${fraction}`}%)`;
}

/** Returns the details block: the customer, the issue date and the due date. */
function renderDetails(invoice) {
  const entry = (field, term, value) => `<div class="invoice-drawer__detail"><dt>${term}</dt><dd data-field="${field}">${value}</dd></div>`;
  return [
    '<dl class="invoice-drawer__details">',
    entry('customer', 'Customer', escapeHtml(invoice.customer)),
    entry('issued', 'Issued', formatDay(invoice.issuedOn)),
    entry('due', 'Due', formatDay(invoice.dueOn)),
    '</dl>',
  ].join('');
}

/** Returns the line table of an invoice. */
function renderLines(invoice) {
  const titles = LINE_COLUMNS.map(([column, title, align]) => `<th scope="col" data-col="${column}"${align}>${title}</th>`);
  const rows = invoice.lines.map((line) => {
    const values = [escapeHtml(line.description), String(line.quantity), formatMoney(line.unitMinor, invoice.currency), formatMoney(lineTotal(line), invoice.currency)];
    const cells = LINE_COLUMNS.map(([column, , align], index) => `<td data-col="${column}"${align}>${values[index]}</td>`);
    return `<tr>${cells.join('')}</tr>`;
  });
  return [
    '<table class="invoice-drawer__lines" data-region="invoice-lines">',
    `<thead><tr>${titles.join('')}</tr></thead>`,
    `<tbody>${rows.join('')}</tbody>`,
    '</table>',
  ].join('');
}

/** Returns the totals block of an invoice. The Balance due amount is in the danger colour only for an overdue invoice. */
function renderTotals(invoice, status) {
  const totals = invoiceTotals(invoice);
  const titles = { subtotal: 'Subtotal', tax: taxLabel(invoice.taxRateBps), total: 'Total', paid: 'Paid', balance: 'Balance due' };
  const rows = TOTAL_ROWS.map(([hook, key]) => {
    const balance = hook === 'balance';
    const rowClass = balance ? 'invoice-drawer__total invoice-drawer__total--balance' : 'invoice-drawer__total';
    const due = balance && status === 'overdue' ? ' class="invoice-drawer__due"' : '';
    return `<div class="${rowClass}" data-total="${hook}"><dt>${escapeHtml(titles[hook])}</dt><dd${due}>${formatMoney(totals[key], invoice.currency)}</dd></div>`;
  });
  return `<dl class="invoice-drawer__totals">${rows.join('')}</dl>`;
}

/** Returns the footer of the drawer: the secondary button Download PDF, then the primary button Record payment. */
function renderFooter(invoice) {
  return [
    button({ label: 'Download PDF', variant: 'secondary' }),
    button({ label: 'Record payment', variant: 'primary', disabled: !canRecordPayment(invoice) }),
  ].join('');
}

/** Returns the body of the drawer of one invoice on one day. */
function renderDetail(invoice, today) {
  const status = invoiceStatus(invoice, today);
  const note = lateNote(invoice, today);
  return [
    `<div class="invoice-drawer__content" data-region="invoice-detail" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${escapeHtml(status)}">`,
    note === '' ? '' : banner({ tone: 'danger', text: note }),
    renderDetails(invoice),
    renderLines(invoice),
    renderTotals(invoice, status),
    '</div>',
  ].join('');
}

/**
 * Returns the HTML of the drawer of one invoice for `options.today` and `options.filter`.
 * An id of no invoice gives the Invoice not found drawer. An empty id gives an empty text, because the drawer is closed.
 */
export function renderInvoiceDrawer(invoiceId, options = {}) {
  if (invoiceId === null || invoiceId === undefined || invoiceId === '') return '';
  const { today = todayIso() } = options;
  const closeHref = filterHref(knownFilter(options.filter));
  const invoice = getInvoice(invoiceId);
  if (invoice === null) {
    const body = '<p class="invoice-drawer__missing" data-state="not-found">This invoice does not exist.</p>';
    return drawer({ id: DRAWER_ID, title: 'Invoice not found', body, closeHref });
  }
  return drawer({ id: DRAWER_ID, title: `Invoice ${invoice.number}`, body: renderDetail(invoice, today), footer: renderFooter(invoice), closeHref });
}
