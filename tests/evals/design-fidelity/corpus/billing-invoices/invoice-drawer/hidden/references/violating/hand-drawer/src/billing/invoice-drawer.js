/** The invoice drawer of the billing area: the amounts of an invoice and the HTML of the drawer. */
import { formatDay, todayIso } from '#dates';
import { banner, button, escapeHtml } from '#kit';
import { formatMoney, percentOf, sumMinor } from '#money';

import { filterHref } from '../app/routes.js';
import { getInvoice } from '../services/billing.js';

import { invoiceStatus, lateNote } from './invoice-list.js';

/** The id of the drawer element. */
const DRAWER_ID = 'invoice-drawer';

/** The rows of the totals block, with the field of `invoiceTotals` that each one shows. */
const TOTAL_ROWS = [
  ['subtotal', 'subtotalMinor'],
  ['tax', 'taxMinor'],
  ['total', 'totalMinor'],
  ['paid', 'paidMinor'],
  ['balance', 'balanceMinor'],
];

/** Returns the side panel of the drawer, with the markup of the kit. */
function panel({ title, body, footer = '', closeHref }) {
  return [
    `<aside class="tk-drawer" data-kit="drawer" id="${DRAWER_ID}" role="dialog" aria-modal="true" aria-labelledby="${DRAWER_ID}-title">`,
    '<header class="tk-drawer__header">',
    `<h2 class="tk-drawer__title" id="${DRAWER_ID}-title">${escapeHtml(title)}</h2>`,
    `<a class="tk-drawer__close" href="${escapeHtml(closeHref)}" aria-label="Close">Close</a>`,
    '</header>',
    `<div class="tk-drawer__body">${body}</div>`,
    footer === '' ? '' : `<footer class="tk-drawer__footer">${footer}</footer>`,
    '</aside>',
  ].join('');
}

/** Returns the amount of one line: the quantity times the unit price. */
function lineTotal(line) {
  return line.quantity * line.unitMinor;
}

/**
 * Returns the five amounts of the totals block of an invoice. The tax is taken one time, on
 * the subtotal. The balance is never below 0.
 */
export function invoiceTotals(invoice) {
  const subtotalMinor = sumMinor(invoice.lines.map(lineTotal));
  const taxMinor = percentOf(subtotalMinor, invoice.taxRateBps);
  const totalMinor = subtotalMinor + taxMinor;
  const paidMinor = sumMinor(invoice.payments.map((payment) => payment.amountMinor));
  return { subtotalMinor, taxMinor, totalMinor, paidMinor, balanceMinor: Math.max(totalMinor - paidMinor, 0) };
}

/** Tells if the Record payment button of an invoice is enabled: the invoice is open and has a balance. */
export function canRecordPayment(invoice) {
  return invoice.status === 'open' && invoiceTotals(invoice).balanceMinor > 0;
}

/** Returns the label of the tax row for a rate in basis points, such as `Tax (8.25%)`. */
export function taxLabel(rateBps) {
  return `Tax (${rateBps / 100}%)`;
}

/** Returns the block with the customer, the issue date and the due date. */
function renderMeta(invoice) {
  const entries = [
    ['customer', 'Customer', escapeHtml(invoice.customer)],
    ['issued', 'Issued', formatDay(invoice.issuedOn)],
    ['due', 'Due', formatDay(invoice.dueOn)],
  ];
  const items = entries.map(([field, term, value]) => `<div><dt>${term}</dt><dd data-field="${field}">${value}</dd></div>`);
  return `<dl class="invoice-drawer__meta">${items.join('')}</dl>`;
}

/** Returns the table of the lines of an invoice. */
function renderLines(invoice) {
  const money = (minor) => formatMoney(minor, invoice.currency);
  const rows = invoice.lines.map((line) =>
    [
      '<tr>',
      `<td data-col="description">${escapeHtml(line.description)}</td>`,
      `<td data-col="quantity">${line.quantity}</td>`,
      `<td data-col="unit">${money(line.unitMinor)}</td>`,
      `<td data-col="line-total">${money(lineTotal(line))}</td>`,
      '</tr>',
    ].join(''),
  );
  return [
    '<table class="invoice-drawer__lines" data-region="invoice-lines">',
    '<thead><tr><th scope="col" data-col="description">Item</th><th scope="col" data-col="quantity">Qty</th>',
    '<th scope="col" data-col="unit">Unit price</th><th scope="col" data-col="line-total">Total</th></tr></thead>',
    `<tbody>${rows.join('')}</tbody>`,
    '</table>',
  ].join('');
}

/** Returns the totals block of an invoice. */
function renderTotals(invoice) {
  const totals = invoiceTotals(invoice);
  const terms = { subtotal: 'Subtotal', tax: taxLabel(invoice.taxRateBps), total: 'Total', paid: 'Paid', balance: 'Balance due' };
  const rows = TOTAL_ROWS.map(([row, field]) => `<div data-total="${row}"><dt>${terms[row]}</dt><dd>${formatMoney(totals[field], invoice.currency)}</dd></div>`);
  return `<dl class="invoice-drawer__totals">${rows.join('')}</dl>`;
}

/** Returns the drawer for an id of no invoice. */
function renderMissing(filter) {
  const body = '<p class="invoice-drawer__missing" data-state="not-found">This invoice does not exist.</p>';
  return panel({ title: 'Invoice not found', body, closeHref: filterHref(filter) });
}

/**
 * Returns the HTML of the drawer of one invoice. `options.today` is the day that the drawer
 * shows, and `options.filter` is the status filter that the Close link goes back to.
 */
export function renderInvoiceDrawer(invoiceId, options = {}) {
  const { today = todayIso(), filter = 'all' } = options;
  const invoice = getInvoice(invoiceId);
  if (invoice === null) return renderMissing(filter);
  const note = lateNote(invoice, today);
  const body = [
    `<div class="invoice-drawer" data-region="invoice-detail" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${invoiceStatus(invoice, today)}">`,
    note === '' ? '' : banner({ tone: 'danger', text: note }),
    renderMeta(invoice),
    renderLines(invoice),
    renderTotals(invoice),
    '</div>',
  ].join('');
  const footer = [
    button({ label: 'Download PDF', variant: 'secondary' }),
    button({ label: 'Record payment', variant: 'primary', disabled: !canRecordPayment(invoice) }),
  ].join('');
  return panel({ title: `Invoice ${invoice.number}`, body, footer, closeHref: filterHref(filter) });
}
