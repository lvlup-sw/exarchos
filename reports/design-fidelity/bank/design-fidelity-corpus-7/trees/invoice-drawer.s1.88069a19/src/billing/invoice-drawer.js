/** The invoice drawer of the billing area: the totals, the payment rule and the HTML of the drawer. */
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

/** Returns the five amounts of the totals block of an invoice. The tax is taken one time on the subtotal, and the balance is never below 0. */
export function invoiceTotals(invoice) {
  const subtotalMinor = sumMinor(invoice.lines.map((line) => line.quantity * line.unitMinor));
  const taxMinor = percentOf(subtotalMinor, invoice.taxRateBps);
  const totalMinor = subtotalMinor + taxMinor;
  const paidMinor = invoice.paidMinor;
  const balanceMinor = Math.max(0, totalMinor - paidMinor);
  return { subtotalMinor, taxMinor, totalMinor, paidMinor, balanceMinor };
}

/** Tells if the Record payment button of an invoice is enabled: an open invoice with a balance due above 0. */
export function canRecordPayment(invoice) {
  return invoice.status === 'open' && invoiceTotals(invoice).balanceMinor > 0;
}

/** Returns the label of the tax row for a rate in basis points. The rate has no zero at its end. */
export function taxLabel(rateBps) {
  const whole = Math.trunc(rateBps / BPS_PER_PERCENT);
  const fraction = String(rateBps % BPS_PER_PERCENT).padStart(2, '0').replace(/0+$/, '');
  return `Tax (${fraction === '' ? whole : `${whole}.${fraction}`}%)`;
}

/** Returns one term and its value of the details block. */
function detail(term, field, value) {
  return `<div><dt>${term}</dt><dd data-field="${field}">${value}</dd></div>`;
}

/** Returns the line table of an invoice. */
function renderLines(invoice) {
  const money = (minor) => formatMoney(minor, invoice.currency);
  const rows = invoice.lines.map((line) => [
    '<tr>',
    `<td data-col="description">${escapeHtml(line.description)}</td>`,
    `<td data-col="quantity">${line.quantity}</td>`,
    `<td data-col="unit">${money(line.unitMinor)}</td>`,
    `<td data-col="line-total">${money(line.quantity * line.unitMinor)}</td>`,
    '</tr>',
  ].join(''));
  return [
    '<table class="invoice-drawer__lines" data-region="invoice-lines">',
    '<thead><tr>',
    '<th scope="col" data-col="description">Item</th>',
    '<th scope="col" data-col="quantity">Qty</th>',
    '<th scope="col" data-col="unit">Unit price</th>',
    '<th scope="col" data-col="line-total">Total</th>',
    '</tr></thead>',
    `<tbody>${rows.join('')}</tbody>`,
    '</table>',
  ].join('');
}

/** Returns the totals block of an invoice. The balance row is late for an overdue invoice. */
function renderTotals(invoice, late) {
  const totals = invoiceTotals(invoice);
  const row = (key, term, minor, extra = '') =>
    `<div class="invoice-drawer__total${extra}" data-total="${key}"><dt>${term}</dt><dd>${formatMoney(minor, invoice.currency)}</dd></div>`;
  return [
    '<dl class="invoice-drawer__totals">',
    row('subtotal', 'Subtotal', totals.subtotalMinor),
    row('tax', taxLabel(invoice.taxRateBps), totals.taxMinor),
    row('total', 'Total', totals.totalMinor),
    row('paid', 'Paid', totals.paidMinor),
    row('balance', 'Balance due', totals.balanceMinor, late ? ' invoice-drawer__balance invoice-drawer__balance--late' : ' invoice-drawer__balance'),
    '</dl>',
  ].join('');
}

/** Returns the drawer for an id of no invoice. */
function renderNotFound(closeHref) {
  const body = '<p class="invoice-drawer__missing" data-state="not-found">This invoice does not exist.</p>';
  return drawer({ id: DRAWER_ID, title: 'Invoice not found', body, closeHref });
}

/** Returns the HTML of the drawer of one invoice for `options.today` and `options.filter`. */
export function renderInvoiceDrawer(invoiceId, options = {}) {
  const { today = todayIso() } = options;
  const closeHref = filterHref(knownFilter(options.filter));
  const invoice = getInvoice(invoiceId);
  if (invoice === null) return renderNotFound(closeHref);
  const status = invoiceStatus(invoice, today);
  const note = lateNote(invoice, today);
  const body = [
    `<div class="invoice-drawer" data-region="invoice-detail" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${escapeHtml(status)}">`,
    note === '' ? '' : banner({ tone: 'danger', text: note }),
    '<dl class="invoice-drawer__details">',
    detail('Customer', 'customer', escapeHtml(invoice.customer)),
    detail('Issued', 'issued', formatDay(invoice.issuedOn)),
    detail('Due', 'due', formatDay(invoice.dueOn)),
    '</dl>',
    renderLines(invoice),
    renderTotals(invoice, note !== ''),
    '</div>',
  ].join('');
  const footer = [
    button({ label: 'Download PDF', variant: 'secondary' }),
    button({ label: 'Record payment', variant: 'primary', disabled: !canRecordPayment(invoice) }),
  ].join('');
  return drawer({ id: DRAWER_ID, title: `Invoice ${invoice.number}`, body, footer, closeHref });
}
