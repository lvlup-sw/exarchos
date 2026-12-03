/** The invoice drawer of the billing area: the amounts, the rules and the HTML of the drawer. */
import { formatDay } from '#dates';
import { banner, button, drawer, escapeHtml } from '#kit';
import { formatMoney, percentOf, sumMinor } from '#money';

import { filterHref } from '../app/routes.js';
import { getInvoice } from '../services/billing.js';

import { invoiceStatus, lateNote } from './invoice-list.js';

/** Returns the five amounts of the totals block of an invoice. The balance is never below 0. */
export function invoiceTotals(invoice) {
  const subtotalMinor = sumMinor(invoice.lines.map((line) => line.quantity * line.unitMinor));
  const taxMinor = percentOf(subtotalMinor, invoice.taxRateBps);
  const totalMinor = subtotalMinor + taxMinor;
  const paidMinor = invoice.paidMinor;
  return { subtotalMinor, taxMinor, totalMinor, paidMinor, balanceMinor: Math.max(0, totalMinor - paidMinor) };
}

/** Tells if the Record payment button of an invoice is enabled. */
export function canRecordPayment(invoice) {
  return invoice.status === 'open' && invoiceTotals(invoice).balanceMinor > 0;
}

/** Returns the label of the tax row for a rate in basis points. */
export function taxLabel(rateBps) {
  return `Tax (${Number((rateBps / 100).toFixed(2))}%)`;
}

/** The id of the drawer element. */
const DRAWER_ID = 'invoice-drawer';

/** Returns one labelled value of the details block. */
function detail(field, label, value) {
  return `<div><dt>${label}</dt><dd data-field="${field}">${escapeHtml(value)}</dd></div>`;
}

/** Returns the line table. */
function renderLines(invoice) {
  const cell = (col, html, right) => `<td data-col="${col}"${right ? ' class="invoice-drawer__num"' : ''}>${html}</td>`;
  const head = (col, title, right) => `<th scope="col" data-col="${col}"${right ? ' class="invoice-drawer__num"' : ''}>${title}</th>`;
  const rows = invoice.lines.map((line) => `<tr>${[
    cell('description', escapeHtml(line.description), false),
    cell('quantity', String(line.quantity), true),
    cell('unit', formatMoney(line.unitMinor, invoice.currency), true),
    cell('line-total', formatMoney(line.quantity * line.unitMinor, invoice.currency), true),
  ].join('')}</tr>`);
  return [
    '<table class="invoice-drawer__lines" data-region="invoice-lines">',
    `<thead><tr>${head('description', 'Item', false)}${head('quantity', 'Qty', true)}${head('unit', 'Unit price', true)}${head('line-total', 'Total', true)}</tr></thead>`,
    `<tbody>${rows.join('')}</tbody>`,
    '</table>',
  ].join('');
}

/** Returns the totals block. */
function renderTotals(invoice, status) {
  const totals = invoiceTotals(invoice);
  const money = (minor) => formatMoney(minor, invoice.currency);
  const row = (key, label, minor, extra = '') => `<div data-total="${key}"${extra}><dt>${label}</dt><dd>${money(minor)}</dd></div>`;
  const due = status === 'overdue' ? '<dt>Balance due</dt><dd class="invoice-drawer__due">' : '<dt>Balance due</dt><dd>';
  return [
    '<dl class="invoice-drawer__totals">',
    row('subtotal', 'Subtotal', totals.subtotalMinor),
    row('tax', taxLabel(invoice.taxRateBps), totals.taxMinor),
    row('total', 'Total', totals.totalMinor),
    row('paid', 'Paid', totals.paidMinor),
    `<div class="invoice-drawer__balance" data-total="balance">${due}${money(totals.balanceMinor)}</dd></div>`,
    '</dl>',
  ].join('');
}

/** Returns the HTML of the drawer of one invoice. */
export function renderInvoiceDrawer(invoiceId, options = {}) {
  const closeHref = filterHref(options.filter ?? 'all');
  const invoice = getInvoice(invoiceId);
  if (invoice === null) {
    const body = '<p class="invoice-drawer__missing" data-state="not-found">This invoice does not exist.</p>';
    return drawer({ id: DRAWER_ID, title: 'Invoice not found', body, closeHref });
  }
  const today = options.today;
  const status = invoiceStatus(invoice, today);
  const note = lateNote(invoice, today);
  const blocks = [
    note === '' ? '' : banner({ tone: 'danger', text: note }),
    `<dl class="invoice-drawer__details">${detail('customer', 'Customer', invoice.customer)}${detail('issued', 'Issued', formatDay(invoice.issuedOn))}${detail('due', 'Due', formatDay(invoice.dueOn))}</dl>`,
    renderLines(invoice),
    renderTotals(invoice, status),
  ].filter((block) => block !== '');
  const body = `<div class="invoice-drawer" data-region="invoice-detail" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${status}">${blocks.join('')}</div>`;
  const footer = [
    button({ label: 'Download PDF', variant: 'secondary' }),
    button({ label: 'Record payment', variant: 'primary', disabled: !canRecordPayment(invoice) }),
  ].join('');
  return drawer({ id: DRAWER_ID, title: `Invoice ${invoice.number}`, body, footer, closeHref });
}
