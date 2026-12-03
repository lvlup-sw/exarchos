/** The invoice drawer of the billing area: the amounts of one invoice and the HTML of the drawer. */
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

/** The columns of the line table, with the title of each one. */
const LINE_COLUMNS = [
  ['description', 'Item'],
  ['quantity', 'Qty'],
  ['unit', 'Unit price'],
  ['line-total', 'Total'],
];

/** Returns the amount of one line: the quantity times the unit price. */
function lineTotal(line) {
  return line.quantity * line.unitMinor;
}

/**
 * Returns the amount that the invoice has as paid. It is the sum of the payments.
 * It is never less than the paid figure that the service gives.
 */
function paidOf(invoice) {
  const payments = sumMinor((invoice.payments ?? []).map((payment) => payment.amountMinor));
  return Math.max(payments, invoice.paidMinor ?? 0);
}

/**
 * Returns the five amounts of the totals block of an invoice.
 * The tax is taken one time on the subtotal. The balance is never below 0.
 */
export function invoiceTotals(invoice) {
  const subtotalMinor = sumMinor(invoice.lines.map(lineTotal));
  const taxMinor = percentOf(subtotalMinor, invoice.taxRateBps);
  const totalMinor = subtotalMinor + taxMinor;
  const paidMinor = paidOf(invoice);
  return { subtotalMinor, taxMinor, totalMinor, paidMinor, balanceMinor: Math.max(0, totalMinor - paidMinor) };
}

/** Tells if the Record payment button of an invoice is enabled: the invoice is open and its balance is above 0. */
export function canRecordPayment(invoice) {
  return invoice.status === 'open' && invoiceTotals(invoice).balanceMinor > 0;
}

/** Returns the label of the tax row for a rate in basis points. The rate has no zero at its end. */
export function taxLabel(rateBps) {
  const whole = Math.trunc(rateBps / BPS_PER_PERCENT);
  const fraction = String(rateBps % BPS_PER_PERCENT).padStart(2, '0').replace(/0+$/, '');
  return `Tax (${fraction === '' ? whole : `${whole}.${fraction}`}%)`;
}

/** Returns one term of the details and its value. `field` is the hook of the value. */
function renderDetail(term, field, value) {
  return `<div class="invoice-drawer__detail"><dt>${term}</dt><dd data-field="${field}">${escapeHtml(value)}</dd></div>`;
}

/** Returns the details of an invoice: the customer, the issue date and the due date. */
function renderDetails(invoice) {
  return [
    '<dl class="invoice-drawer__details">',
    renderDetail('Customer', 'customer', invoice.customer),
    renderDetail('Issued', 'issued', formatDay(invoice.issuedOn)),
    renderDetail('Due', 'due', formatDay(invoice.dueOn)),
    '</dl>',
  ].join('');
}

/** Returns the row of one line of an invoice. */
function renderLine(line, currency) {
  return [
    '<tr>',
    `<td data-col="description">${escapeHtml(line.description)}</td>`,
    `<td data-col="quantity">${escapeHtml(line.quantity)}</td>`,
    `<td data-col="unit">${formatMoney(line.unitMinor, currency)}</td>`,
    `<td data-col="line-total">${formatMoney(lineTotal(line), currency)}</td>`,
    '</tr>',
  ].join('');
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

/** Returns the totals block of an invoice. The amount is the last child of each row. */
function renderTotals(invoice) {
  const totals = invoiceTotals(invoice);
  const rows = [
    ['subtotal', 'Subtotal', totals.subtotalMinor],
    ['tax', taxLabel(invoice.taxRateBps), totals.taxMinor],
    ['total', 'Total', totals.totalMinor],
    ['paid', 'Paid', totals.paidMinor],
    ['balance', 'Balance due', totals.balanceMinor],
  ];
  const html = rows.map(
    ([name, label, minor]) =>
      `<div class="invoice-drawer__total" data-total="${name}"><dt>${escapeHtml(label)}</dt><dd>${formatMoney(minor, invoice.currency)}</dd></div>`,
  );
  return `<dl class="invoice-drawer__totals">${html.join('')}</dl>`;
}

/** Returns the content of the drawer of an invoice. An overdue invoice gets the late note as a banner first. */
function renderContent(invoice, today) {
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

/** Returns the buttons of the drawer footer: Download PDF first, then Record payment. */
function renderFooter(invoice) {
  return [
    button({ label: 'Download PDF', variant: 'secondary' }),
    button({ label: 'Record payment', variant: 'primary', disabled: !canRecordPayment(invoice) }),
  ].join('');
}

/**
 * Returns the HTML of the drawer of one invoice. `options.today` is the day that the drawer shows.
 * `options.filter` is the status filter of the page, and the Close link keeps it.
 * An id of no invoice gives a drawer with a text only.
 */
export function renderInvoiceDrawer(invoiceId, options = {}) {
  const { today = todayIso() } = options;
  const closeHref = filterHref(knownFilter(options.filter));
  const invoice = getInvoice(invoiceId);
  if (invoice === null) {
    const body = '<p class="invoice-drawer__missing" data-state="not-found">This invoice does not exist.</p>';
    return drawer({ id: DRAWER_ID, title: 'Invoice not found', body, closeHref });
  }
  return drawer({
    id: DRAWER_ID,
    title: `Invoice ${invoice.number}`,
    body: renderContent(invoice, today),
    footer: renderFooter(invoice),
    closeHref,
  });
}
