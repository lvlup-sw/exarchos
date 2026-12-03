/** The invoice drawer of the billing area: the totals, the tax label and the HTML of the drawer. */
import { formatDay, todayIso } from '#dates';
import { banner, button, drawer, escapeHtml } from '#kit';
import { formatMoney, percentOf, sumMinor } from '#money';

import { filterHref } from '../app/routes.js';
import { getInvoice } from '../services/billing.js';

import { invoiceStatus, lateNote } from './invoice-list.js';

/** The columns of the line table: the key, the title and whether the column aligns to the right. */
const LINE_COLUMNS = [
  ['description', 'Item', false],
  ['quantity', 'Qty', true],
  ['unit', 'Unit price', true],
  ['line-total', 'Total', true],
];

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

/** Returns the label of the tax row for a rate in basis points. The rate has no zero at its end. */
export function taxLabel(rateBps) {
  return `Tax (${Number((rateBps / 100).toFixed(2))}%)`;
}

/** Returns the details block of an invoice. */
function renderDetails(invoice) {
  const entry = (field, title, value) => `<div><dt>${title}</dt><dd data-field="${field}">${escapeHtml(value)}</dd></div>`;
  return [
    '<dl class="invoice-drawer__details">',
    entry('customer', 'Customer', invoice.customer),
    entry('issued', 'Issued', formatDay(invoice.issuedOn)),
    entry('due', 'Due', formatDay(invoice.dueOn)),
    '</dl>',
  ].join('');
}

/** Returns the line table of an invoice. */
function renderLines(invoice) {
  const cell = (tag, key, right, content) => `<${tag} data-col="${key}"${right ? ' data-align="end"' : ''}>${content}</${tag}>`;
  const head = LINE_COLUMNS.map(([key, title, right]) => cell('th', key, right, title)).join('');
  const rows = invoice.lines.map((line) => {
    const values = {
      description: escapeHtml(line.description),
      quantity: String(line.quantity),
      unit: formatMoney(line.unitMinor, invoice.currency),
      'line-total': formatMoney(line.quantity * line.unitMinor, invoice.currency),
    };
    return `<tr>${LINE_COLUMNS.map(([key, , right]) => cell('td', key, right, values[key])).join('')}</tr>`;
  });
  return `<table class="invoice-drawer__lines" data-region="invoice-lines"><thead><tr>${head}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
}

/** Returns the totals block of an invoice. The balance amount is red for an overdue invoice only. */
function renderTotals(invoice, status) {
  const totals = invoiceTotals(invoice);
  const money = (minor) => formatMoney(minor, invoice.currency);
  const row = (key, title, minor, extra = '') => `<div data-total="${key}"><dt>${title}</dt><dd${extra}>${money(minor)}</dd></div>`;
  const late = status === 'overdue' && totals.balanceMinor > 0 ? ' data-overdue="true"' : '';
  return [
    '<dl class="invoice-drawer__totals">',
    row('subtotal', 'Subtotal', totals.subtotalMinor),
    row('tax', taxLabel(invoice.taxRateBps), totals.taxMinor),
    row('total', 'Total', totals.totalMinor),
    row('paid', 'Paid', totals.paidMinor),
    row('balance', 'Balance due', totals.balanceMinor, late),
    '</dl>',
  ].join('');
}

/** Returns the HTML of the drawer of one invoice. An id of no invoice gives the not-found drawer. */
export function renderInvoiceDrawer(invoiceId, options = {}) {
  const { today = todayIso(), filter = 'all' } = options;
  const closeHref = filterHref(filter);
  const invoice = getInvoice(invoiceId);
  if (invoice === null) {
    return drawer({
      id: 'invoice-drawer',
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
    renderTotals(invoice, status),
    '</div>',
  ].join('');
  const footer = [button({ label: 'Download PDF' }), button({ label: 'Record payment', variant: 'primary', disabled: !canRecordPayment(invoice) })].join('');
  return drawer({ id: 'invoice-drawer', title: `Invoice ${invoice.number}`, body, footer, closeHref });
}
