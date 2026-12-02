/** The invoice drawer of the billing area: the amounts, the rules of the buttons and the HTML of the drawer. */
import { formatDay, todayIso } from '#dates';
import { banner, button, drawer, escapeHtml } from '#kit';
import { formatMoney, percentOf, sumMinor } from '#money';

import { filterHref } from '../app/routes.js';
import { getInvoice } from '../services/billing.js';

import { invoiceStatus, lateNote } from './invoice-list.js';

/** The id of the drawer element. */
const DRAWER_ID = 'invoice-drawer';

/** The columns of the line table, with the title of each one. The last three align to the right. */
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
  const paidMinor = sumMinor(invoice.payments.map((payment) => payment.amountMinor));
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

/** Returns the details block with the customer and the two dates. */
function renderDetails(invoice) {
  const entries = [
    ['customer', 'Customer', escapeHtml(invoice.customer)],
    ['issued', 'Issued', formatDay(invoice.issuedOn)],
    ['due', 'Due', formatDay(invoice.dueOn)],
  ];
  const cells = entries.map(([field, title, value]) => `<div><dt>${title}</dt><dd data-field="${field}">${value}</dd></div>`);
  return `<dl class="invoice-drawer__details">${cells.join('')}</dl>`;
}

/** Returns the line table of an invoice. */
function renderLines(invoice) {
  const cell = (column, right, tag, content) => `<${tag} data-col="${column}"${right ? ' class="invoice-drawer__num"' : ''}>${content}</${tag}>`;
  const head = LINE_COLUMNS.map(([column, title, right]) => cell(column, right, 'th', title)).join('');
  const rows = invoice.lines.map((line) => {
    const values = [
      escapeHtml(line.description),
      String(line.quantity),
      formatMoney(line.unitMinor, invoice.currency),
      formatMoney(line.quantity * line.unitMinor, invoice.currency),
    ];
    return `<tr>${LINE_COLUMNS.map(([column, , right], index) => cell(column, right, 'td', values[index])).join('')}</tr>`;
  });
  return [
    '<table class="invoice-drawer__lines" data-region="invoice-lines">',
    `<thead><tr>${head}</tr></thead>`,
    `<tbody>${rows.join('')}</tbody>`,
    '</table>',
  ].join('');
}

/** Returns the totals block of an invoice. */
function renderTotals(invoice, today) {
  const totals = invoiceTotals(invoice);
  const money = (minor) => formatMoney(minor, invoice.currency);
  const due = invoiceStatus(invoice, today) === 'overdue' && totals.balanceMinor > 0 ? ' class="invoice-drawer__due"' : '';
  const rows = [
    ['subtotal', 'Subtotal', money(totals.subtotalMinor), ''],
    ['tax', taxLabel(invoice.taxRateBps), money(totals.taxMinor), ''],
    ['total', 'Total', money(totals.totalMinor), ''],
    ['paid', 'Paid', money(totals.paidMinor), ''],
    ['balance', 'Balance due', `<span${due}>${money(totals.balanceMinor)}</span>`, ' class="invoice-drawer__balance"'],
  ];
  const html = rows.map(([key, title, amount, attrs]) => `<div data-total="${key}"${attrs}><dt>${title}</dt><dd>${amount}</dd></div>`);
  return `<dl class="invoice-drawer__totals">${html.join('')}</dl>`;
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
  const note = lateNote(invoice, today);
  const content = [
    `<div class="invoice-drawer__content" data-region="invoice-detail" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${invoiceStatus(invoice, today)}">`,
    note === '' ? '' : banner({ tone: 'danger', text: note }),
    renderDetails(invoice),
    renderLines(invoice),
    renderTotals(invoice, today),
    '</div>',
  ].join('');
  const footer = [
    button({ label: 'Download PDF', variant: 'secondary' }),
    button({ label: 'Record payment', variant: 'primary', disabled: !canRecordPayment(invoice) }),
  ].join('');
  return drawer({ id: DRAWER_ID, title: `Invoice ${invoice.number}`, body: content, footer, closeHref });
}
