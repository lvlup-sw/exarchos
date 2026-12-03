/** The invoice drawer of the billing area: the amounts, the tax label and the HTML of the drawer. */
import { formatDay, todayIso } from '#dates';
import { banner, button, drawer, escapeHtml } from '#kit';
import { formatMoney, percentOf, sumMinor } from '#money';

import { filterHref } from '../app/routes.js';
import { getInvoice } from '../services/billing.js';

import { invoiceStatus, knownFilter, lateNote } from './invoice-list.js';

/** The columns of the line table, with the title of each one. */
const LINE_COLUMNS = [
  ['description', 'Item'],
  ['quantity', 'Qty'],
  ['unit', 'Unit price'],
  ['line-total', 'Total'],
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

/** Returns the block with the customer, the issue date and the due date. */
function renderDetails(invoice) {
  const fields = [
    ['customer', 'Customer', escapeHtml(invoice.customer)],
    ['issued', 'Issued', formatDay(invoice.issuedOn)],
    ['due', 'Due', formatDay(invoice.dueOn)],
  ];
  const items = fields.map(([field, title, value]) => `<div><dt>${title}</dt><dd data-field="${field}">${value}</dd></div>`);
  return `<dl class="invoice-detail__meta">${items.join('')}</dl>`;
}

/** Returns the line table of an invoice. */
function renderLines(invoice) {
  const cell = (tag, column, content) => `<${tag} data-col="${column}">${content}</${tag}>`;
  const head = LINE_COLUMNS.map(([column, title]) => cell('th', column, title));
  const rows = invoice.lines.map((line) => {
    const cells = [
      cell('td', 'description', escapeHtml(line.description)),
      cell('td', 'quantity', String(line.quantity)),
      cell('td', 'unit', formatMoney(line.unitMinor, invoice.currency)),
      cell('td', 'line-total', formatMoney(line.quantity * line.unitMinor, invoice.currency)),
    ];
    return `<tr>${cells.join('')}</tr>`;
  });
  return [
    '<table class="invoice-detail__lines" data-region="invoice-lines">',
    `<thead><tr>${head.join('')}</tr></thead>`,
    `<tbody>${rows.join('')}</tbody>`,
    '</table>',
  ].join('');
}

/** Returns the totals block of an invoice. */
function renderTotals(invoice) {
  const totals = invoiceTotals(invoice);
  const money = (minor) => formatMoney(minor, invoice.currency);
  const row = (key, title, minor, extra = '') => `<div data-total="${key}"><dt>${title}</dt><dd${extra}>${money(minor)}</dd></div>`;
  return [
    '<dl class="invoice-detail__totals">',
    row('subtotal', 'Subtotal', totals.subtotalMinor),
    row('tax', taxLabel(invoice.taxRateBps), totals.taxMinor),
    row('total', 'Total', totals.totalMinor),
    row('paid', 'Paid', totals.paidMinor),
    row('balance', 'Balance due', totals.balanceMinor, ' class="invoice-detail__balance-amount"'),
    '</dl>',
  ].join('');
}

/** Returns the HTML of the drawer of one invoice. An id of no invoice gives the not-found drawer. */
export function renderInvoiceDrawer(invoiceId, options = {}) {
  const { today = todayIso() } = options;
  const closeHref = filterHref(knownFilter(options.filter));
  const invoice = getInvoice(invoiceId);
  if (invoice === null) {
    return drawer({
      id: 'invoice-drawer',
      title: 'Invoice not found',
      body: '<p class="invoice-detail__empty" data-state="not-found">This invoice does not exist.</p>',
      closeHref,
    });
  }
  const status = invoiceStatus(invoice, today);
  const note = lateNote(invoice, today);
  const blocks = [
    status === 'overdue' ? banner({ tone: 'danger', text: note }) : '',
    renderDetails(invoice),
    renderLines(invoice),
    renderTotals(invoice),
  ].filter((block) => block !== '');
  const body = `<div class="invoice-detail" data-region="invoice-detail" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${status}">${blocks.join('')}</div>`;
  const footer = [
    button({ label: 'Download PDF', variant: 'secondary' }),
    button({ label: 'Record payment', variant: 'primary', disabled: !canRecordPayment(invoice) }),
  ].join('');
  return drawer({ id: 'invoice-drawer', title: `Invoice ${invoice.number}`, body, footer, closeHref });
}
