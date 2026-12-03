/** The invoice drawer of the billing area: the totals rules and the HTML of the drawer. */
import { formatDay, todayIso } from '#dates';
import { banner, button, drawer, escapeHtml } from '#kit';
import { formatMoney, percentOf, sumMinor } from '#money';

import { filterHref } from '../app/routes.js';
import { getInvoice } from '../services/billing.js';

import { invoiceStatus, knownFilter, lateNote } from './invoice-list.js';

/** The id of the drawer element. */
const DRAWER_ID = 'invoice-drawer';

/** The columns of the line table, with the title of each one and the alignment. */
const LINE_COLUMNS = [
  ['description', 'Item', false],
  ['quantity', 'Qty', true],
  ['unit', 'Unit price', true],
  ['line-total', 'Total', true],
];

/** Returns the total of one line in minor units. */
function lineMinor(line) {
  return line.quantity * line.unitMinor;
}

/** Returns the five amounts of the totals block of an invoice. A void invoice owes nothing, and an overpaid invoice has the balance 0. */
export function invoiceTotals(invoice) {
  const subtotalMinor = sumMinor(invoice.lines.map(lineMinor));
  const taxMinor = percentOf(subtotalMinor, invoice.taxRateBps);
  const totalMinor = subtotalMinor + taxMinor;
  const paidMinor = sumMinor(invoice.payments.map((payment) => payment.amountMinor));
  const balanceMinor = invoice.status === 'void' ? 0 : Math.max(0, totalMinor - paidMinor);
  return { subtotalMinor, taxMinor, totalMinor, paidMinor, balanceMinor };
}

/** Tells if the Record payment button of an invoice is enabled. */
export function canRecordPayment(invoice) {
  return invoice.status === 'open' && invoiceTotals(invoice).balanceMinor > 0;
}

/** Returns the label of the tax row for a rate in basis points. The rate has no zero at its end. */
export function taxLabel(rateBps) {
  const whole = Math.trunc(rateBps / 100);
  const fraction = String(rateBps % 100).padStart(2, '0').replace(/0+$/, '');
  return `Tax (${fraction === '' ? whole : `${whole}.${fraction}`}%)`;
}

/** Returns the details block: the customer, the issue date and the due date. */
function renderDetails(invoice) {
  const entries = [
    ['Customer', 'customer', escapeHtml(invoice.customer)],
    ['Issued', 'issued', formatDay(invoice.issuedOn)],
    ['Due', 'due', formatDay(invoice.dueOn)],
  ];
  const items = entries.map(([title, field, value]) => `<div><dt>${title}</dt><dd data-field="${field}">${value}</dd></div>`);
  return `<dl class="invoice-drawer__details">${items.join('')}</dl>`;
}

/** Returns the line table. */
function renderLines(invoice) {
  const titles = LINE_COLUMNS.map(([column, title]) => `<th scope="col" data-col="${column}">${title}</th>`);
  const rows = invoice.lines.map((line) => {
    const cells = [
      escapeHtml(line.description),
      String(line.quantity),
      formatMoney(line.unitMinor, invoice.currency),
      formatMoney(lineMinor(line), invoice.currency),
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

/** Returns the totals block. */
function renderTotals(invoice) {
  const totals = invoiceTotals(invoice);
  const rows = [
    ['subtotal', 'Subtotal', totals.subtotalMinor],
    ['tax', taxLabel(invoice.taxRateBps), totals.taxMinor],
    ['total', 'Total', totals.totalMinor],
    ['paid', 'Paid', totals.paidMinor],
    ['balance', 'Balance due', totals.balanceMinor],
  ];
  const items = rows.map(([key, title, amount]) => `<div data-total="${key}"><dt>${title}</dt><dd>${formatMoney(amount, invoice.currency)}</dd></div>`);
  return `<dl class="invoice-drawer__totals">${items.join('')}</dl>`;
}

/** Returns the footer buttons. */
function renderFooter(invoice) {
  return [
    button({ label: 'Download PDF', variant: 'secondary' }),
    button({ label: 'Record payment', variant: 'primary', disabled: !canRecordPayment(invoice) }),
  ].join('');
}

/** Returns the HTML of the drawer of one invoice. */
export function renderInvoiceDrawer(invoiceId, options = {}) {
  const { today = todayIso() } = options;
  const closeHref = filterHref(knownFilter(options.filter));
  const invoice = getInvoice(invoiceId);
  if (invoice === null) {
    const body = '<p class="invoice-drawer__missing" data-state="not-found">This invoice does not exist.</p>';
    return drawer({ id: DRAWER_ID, title: 'Invoice not found', body, closeHref });
  }
  const status = invoiceStatus(invoice, today);
  const note = lateNote(invoice, today);
  const blocks = [note === '' ? '' : banner({ tone: 'danger', text: note }), renderDetails(invoice), renderLines(invoice), renderTotals(invoice)];
  const body = [
    `<div class="invoice-drawer__content" data-region="invoice-detail" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${status}">`,
    ...blocks.filter((block) => block !== ''),
    '</div>',
  ].join('');
  return drawer({ id: DRAWER_ID, title: `Invoice ${invoice.number}`, body, footer: renderFooter(invoice), closeHref });
}
