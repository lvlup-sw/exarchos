/** The invoice drawer of the billing area: the totals, the rules for payment and the HTML. */
import { formatDay, todayIso } from '#dates';
import { banner, button, drawer, escapeHtml } from '#kit';
import { formatMoney, percentOf, sumMinor } from '#money';

import { filterHref } from '../app/routes.js';
import { getInvoice } from '../services/billing.js';

import { invoiceStatus, knownFilter, lateNote } from './invoice-list.js';

/** The id of the drawer element. */
const DRAWER_ID = 'invoice-drawer';

/** Returns the five amounts of the totals block of an invoice. */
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

/** Returns the label of the tax row for a rate in basis points. */
export function taxLabel(rateBps) {
  const whole = Math.trunc(rateBps / 100);
  const fraction = String(rateBps % 100).padStart(2, '0').replace(/0+$/, '');
  return `Tax (${fraction === '' ? whole : `${whole}.${fraction}`}%)`;
}

/** Returns one row of the totals block. */
function totalRow(key, term, amount) {
  return `<div class="invoice-drawer__total" data-total="${key}"><dt>${escapeHtml(term)}</dt><dd>${amount}</dd></div>`;
}

/** Returns one detail of the invoice, such as the customer. */
function detail(field, term, value) {
  return `<div><dt>${term}</dt><dd data-field="${field}">${escapeHtml(value)}</dd></div>`;
}

/** Returns the line table of an invoice. */
function renderLines(invoice) {
  const { currency } = invoice;
  const head = [['description', 'Item'], ['quantity', 'Qty'], ['unit', 'Unit price'], ['line-total', 'Total']];
  const titles = head.map(([column, title]) => `<th scope="col" data-col="${column}">${title}</th>`).join('');
  const rows = invoice.lines.map((line) => [
    '<tr>',
    `<td data-col="description">${escapeHtml(line.description)}</td>`,
    `<td data-col="quantity">${line.quantity}</td>`,
    `<td data-col="unit">${formatMoney(line.unitMinor, currency)}</td>`,
    `<td data-col="line-total">${formatMoney(line.quantity * line.unitMinor, currency)}</td>`,
    '</tr>',
  ].join(''));
  return [
    '<table class="invoice-drawer__lines" data-region="invoice-lines">',
    `<thead><tr>${titles}</tr></thead>`,
    `<tbody>${rows.join('')}</tbody>`,
    '</table>',
  ].join('');
}

/** Returns the totals block of an invoice. */
function renderTotals(invoice) {
  const totals = invoiceTotals(invoice);
  const money = (minor) => formatMoney(minor, invoice.currency);
  return [
    '<dl class="invoice-drawer__totals">',
    totalRow('subtotal', 'Subtotal', money(totals.subtotalMinor)),
    totalRow('tax', taxLabel(invoice.taxRateBps), money(totals.taxMinor)),
    totalRow('total', 'Total', money(totals.totalMinor)),
    totalRow('paid', 'Paid', money(totals.paidMinor)),
    totalRow('balance', 'Balance due', money(totals.balanceMinor)),
    '</dl>',
  ].join('');
}

/** Returns the content of the drawer of an invoice. */
function renderDetail(invoice, today) {
  const note = lateNote(invoice, today);
  return [
    `<div class="invoice-drawer" data-region="invoice-detail" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${invoiceStatus(invoice, today)}">`,
    note === '' ? '' : banner({ tone: 'danger', text: note }),
    '<dl class="invoice-drawer__details">',
    detail('customer', 'Customer', invoice.customer),
    detail('issued', 'Issued', formatDay(invoice.issuedOn)),
    detail('due', 'Due', formatDay(invoice.dueOn)),
    '</dl>',
    renderLines(invoice),
    renderTotals(invoice),
    '</div>',
  ].join('');
}

/** Returns the HTML of the drawer of one invoice. */
export function renderInvoiceDrawer(invoiceId, options = {}) {
  const { today = todayIso() } = options;
  const closeHref = filterHref(knownFilter(options.filter));
  const invoice = getInvoice(invoiceId);
  if (invoice === null) {
    return drawer({
      id: DRAWER_ID,
      title: 'Invoice not found',
      body: '<p class="invoice-drawer__missing" data-state="not-found">This invoice does not exist.</p>',
      closeHref,
    });
  }
  const footer = [
    button({ label: 'Download PDF', variant: 'secondary' }),
    button({ label: 'Record payment', variant: 'primary', disabled: !canRecordPayment(invoice) }),
  ].join('');
  return drawer({ id: DRAWER_ID, title: `Invoice ${invoice.number}`, body: renderDetail(invoice, today), footer, closeHref });
}
