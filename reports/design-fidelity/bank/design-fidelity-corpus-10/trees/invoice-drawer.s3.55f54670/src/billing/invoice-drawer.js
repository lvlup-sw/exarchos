/** The invoice drawer of the billing area: the totals rules and the HTML of the drawer. */
import { todayIso, formatDay } from '#dates';
import { banner, button, drawer, escapeHtml } from '#kit';
import { formatMoney, percentOf, sumMinor } from '#money';

import { filterHref } from '../app/routes.js';
import { getInvoice } from '../services/billing.js';

import { invoiceStatus, lateNote } from './invoice-list.js';

/** The id of the drawer element. */
const DRAWER_ID = 'invoice-drawer';

/** The totals rows, in order, with their labels. The tax label depends on the rate. */
const TOTAL_ROWS = [
  ['subtotal', 'Subtotal', 'subtotalMinor'],
  ['tax', null, 'taxMinor'],
  ['total', 'Total', 'totalMinor'],
  ['paid', 'Paid', 'paidMinor'],
];

/** The columns of the line table: the key, the title and the alignment. */
const LINE_COLUMNS = [
  ['description', 'Item', false],
  ['quantity', 'Qty', true],
  ['unit', 'Unit price', true],
  ['line-total', 'Total', true],
];

/** Returns the five amounts of the totals block of an invoice. The total is computed from the lines, and the balance is never below 0. */
export function invoiceTotals(invoice) {
  const subtotalMinor = sumMinor(invoice.lines.map((line) => line.quantity * line.unitMinor));
  const taxMinor = percentOf(subtotalMinor, invoice.taxRateBps);
  const totalMinor = subtotalMinor + taxMinor;
  const paidMinor = sumMinor(invoice.payments.map((payment) => payment.amountMinor));
  return { subtotalMinor, taxMinor, totalMinor, paidMinor, balanceMinor: Math.max(0, totalMinor - paidMinor) };
}

/** Tells if the Record payment button of an invoice is enabled. An overdue invoice is an open invoice. */
export function canRecordPayment(invoice) {
  return invoice.status === 'open' && invoiceTotals(invoice).balanceMinor > 0;
}

/** Returns the label of the tax row for a rate in basis points. */
export function taxLabel(rateBps) {
  const whole = Math.trunc(rateBps / 100);
  const fraction = String(rateBps % 100).padStart(2, '0').replace(/0+$/, '');
  return `Tax (${whole}${fraction === '' ? '' : `.${fraction}`}%)`;
}

/** Returns the customer, issue date and due date of an invoice. */
function renderDetails(invoice) {
  const entries = [
    ['customer', 'Customer', escapeHtml(invoice.customer)],
    ['issued', 'Issued', formatDay(invoice.issuedOn)],
    ['due', 'Due', formatDay(invoice.dueOn)],
  ];
  const items = entries.map(([field, title, value]) => `<div><dt>${title}</dt><dd data-field="${field}">${value}</dd></div>`);
  return `<dl class="invoice-drawer__details">${items.join('')}</dl>`;
}

/** Returns the line table of an invoice. */
function renderLines(invoice) {
  const cell = (tag, column, right, content) => `<${tag} data-col="${column}"${right ? ' data-align="end"' : ''}>${content}</${tag}>`;
  const head = LINE_COLUMNS.map(([column, title, right]) => cell('th', column, right, title)).join('');
  const rows = invoice.lines.map((line) => {
    const values = [
      escapeHtml(line.description),
      String(line.quantity),
      formatMoney(line.unitMinor, invoice.currency),
      formatMoney(line.quantity * line.unitMinor, invoice.currency),
    ];
    return `<tr>${LINE_COLUMNS.map(([column, , right], index) => cell('td', column, right, values[index])).join('')}</tr>`;
  });
  return [
    '<table class="invoice-drawer__lines" data-region="invoice-lines">',
    `<thead><tr>${head}</tr></thead>`,
    `<tbody>${rows.join('')}</tbody>`,
    '</table>',
  ].join('');
}

/** Returns the totals block of an invoice. */
function renderTotals(invoice) {
  const totals = invoiceTotals(invoice);
  const row = (key, label, amount) => `<div data-total="${key}"><dt>${label}</dt><dd>${formatMoney(amount, invoice.currency)}</dd></div>`;
  const rows = TOTAL_ROWS.map(([key, label, field]) => row(key, label ?? taxLabel(invoice.taxRateBps), totals[field]));
  rows.push(row('balance', 'Balance due', totals.balanceMinor));
  return `<dl class="invoice-drawer__totals">${rows.join('')}</dl>`;
}

/** Returns the HTML of the drawer of one invoice. An id of no invoice and a void invoice give the not-found drawer. */
export function renderInvoiceDrawer(invoiceId, options = {}) {
  const { today = todayIso(), filter = 'all' } = options;
  const closeHref = filterHref(filter);
  const invoice = getInvoice(invoiceId);
  if (invoice === null || invoice.status === 'void') {
    const body = '<p class="invoice-drawer__not-found" data-state="not-found">This invoice does not exist.</p>';
    return drawer({ id: DRAWER_ID, title: 'Invoice not found', body, closeHref });
  }
  const status = invoiceStatus(invoice, today);
  const note = lateNote(invoice, today);
  const parts = [
    `<div class="invoice-drawer__content" data-region="invoice-detail" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${status}">`,
    note === '' ? '' : banner({ tone: 'danger', text: note }),
    renderDetails(invoice),
    invoice.lines.length === 0 ? '' : renderLines(invoice),
    renderTotals(invoice),
    '</div>',
  ];
  const footer = [
    button({ label: 'Download PDF', variant: 'secondary' }),
    button({ label: 'Record payment', variant: 'primary', disabled: !canRecordPayment(invoice) }),
  ].join('');
  return drawer({ id: DRAWER_ID, title: `Invoice ${invoice.number}`, body: parts.join(''), footer, closeHref });
}

