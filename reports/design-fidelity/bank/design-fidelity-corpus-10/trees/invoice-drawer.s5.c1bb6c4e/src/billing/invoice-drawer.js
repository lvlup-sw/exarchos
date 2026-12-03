/** The invoice drawer of the billing area: the totals rules and the HTML of the drawer. */
import { daysBetween, formatDay, todayIso } from '#dates';
import { banner, button, drawer, escapeHtml } from '#kit';
import { formatMoney, percentOf, sumMinor } from '#money';

import { filterHref } from '../app/routes.js';
import { getInvoice } from '../services/billing.js';

import { invoiceStatus, knownFilter, lateNote } from './invoice-list.js';

/** The columns of the line table: the key, the title and the side of the text. */
const LINE_COLUMNS = [
  ['description', 'Item', 'start'],
  ['quantity', 'Qty', 'end'],
  ['unit', 'Unit price', 'end'],
  ['line-total', 'Total', 'end'],
];

/** Returns the total of one line in minor units. */
function lineTotal(line) {
  return line.quantity * line.unitMinor;
}

/**
 * Returns the five amounts of the totals block of an invoice. The total is the subtotal of the lines
 * plus the tax. The balance is never below 0, and a paid or void invoice has a balance of 0.
 */
export function invoiceTotals(invoice) {
  const subtotalMinor = sumMinor(invoice.lines.map(lineTotal));
  const taxMinor = percentOf(subtotalMinor, invoice.taxRateBps);
  const totalMinor = subtotalMinor + taxMinor;
  const paidMinor = sumMinor(invoice.payments.map((payment) => payment.amountMinor));
  const settled = invoice.status === 'paid' || invoice.status === 'void';
  const balanceMinor = settled ? 0 : Math.max(0, totalMinor - paidMinor);
  return { subtotalMinor, taxMinor, totalMinor, paidMinor, balanceMinor };
}

/** Tells if the Record payment button of an invoice is enabled. */
export function canRecordPayment(invoice) {
  return invoice.status === 'open' && invoiceTotals(invoice).balanceMinor > 0;
}

/** Returns the label of the tax row for a rate in basis points. The rate has no zero at its end. */
export function taxLabel(rateBps) {
  return `Tax (${Number((rateBps / 100).toFixed(2))}%)`;
}

/** Returns one field of the details block. */
function renderField(field, title, value) {
  return `<div><dt>${title}</dt><dd data-field="${field}">${escapeHtml(value)}</dd></div>`;
}

/** Returns the line table of an invoice. */
function renderLines(invoice) {
  const titles = LINE_COLUMNS.map(([column, title]) => `<th scope="col" data-col="${column}">${title}</th>`);
  const rows = invoice.lines.map((line) => {
    const cells = [
      escapeHtml(line.description),
      String(line.quantity),
      formatMoney(line.unitMinor, invoice.currency),
      formatMoney(lineTotal(line), invoice.currency),
    ];
    return `<tr>${LINE_COLUMNS.map(([column], index) => `<td data-col="${column}">${cells[index]}</td>`).join('')}</tr>`;
  });
  return [
    '<table class="invoice-drawer__lines" data-region="invoice-lines">',
    `<thead><tr>${titles.join('')}</tr></thead>`,
    `<tbody>${rows.join('')}</tbody>`,
    '</table>',
  ].join('');
}

/** Returns the totals block of an invoice. Only an overdue invoice marks its balance due. */
function renderTotals(invoice, totals, status) {
  const money = (minor) => formatMoney(minor, invoice.currency);
  const row = (key, title, minor, extra = '') => `<div data-total="${key}"${extra}><dt>${title}</dt><dd>${money(minor)}</dd></div>`;
  const due = status === 'overdue' ? ' class="invoice-drawer__due"' : '';
  return [
    '<dl class="invoice-drawer__totals">',
    row('subtotal', 'Subtotal', totals.subtotalMinor),
    row('tax', taxLabel(invoice.taxRateBps), totals.taxMinor),
    row('total', 'Total', totals.totalMinor),
    row('paid', 'Paid', totals.paidMinor),
    `<div data-total="balance" class="invoice-drawer__balance"><dt>Balance due</dt><dd${due}>${money(totals.balanceMinor)}</dd></div>`,
    '</dl>',
  ].join('');
}

/** Returns the HTML of the drawer of one invoice. */
export function renderInvoiceDrawer(invoiceId, options = {}) {
  const { today = todayIso() } = options;
  const closeHref = filterHref(knownFilter(options.filter));
  const invoice = getInvoice(invoiceId);
  if (invoice === null) {
    const body = '<p class="invoice-drawer__missing" data-state="not-found">This invoice does not exist.</p>';
    return drawer({ id: 'invoice-drawer', title: 'Invoice not found', body, closeHref });
  }
  const status = invoiceStatus(invoice, today);
  const note = lateNote(invoice, today);
  const totals = invoiceTotals(invoice);
  const body = [
    `<div class="invoice-drawer" data-region="invoice-detail" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${status}">`,
    note === '' ? '' : banner({ tone: 'danger', text: note }),
    '<dl class="invoice-drawer__details">',
    renderField('customer', 'Customer', invoice.customer),
    renderField('issued', 'Issued', formatDay(invoice.issuedOn)),
    renderField('due', 'Due', formatDay(invoice.dueOn)),
    '</dl>',
    renderLines(invoice),
    renderTotals(invoice, totals, status),
    '</div>',
  ].filter((part) => part !== '').join('');
  const footer = [
    button({ label: 'Download PDF' }),
    button({ label: 'Record payment', variant: 'primary', disabled: !canRecordPayment(invoice) }),
  ].join('');
  return drawer({ id: 'invoice-drawer', title: `Invoice ${invoice.number}`, body, footer, closeHref });
}
