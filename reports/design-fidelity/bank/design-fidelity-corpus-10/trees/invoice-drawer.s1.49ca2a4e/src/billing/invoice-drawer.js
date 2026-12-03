/** The invoice drawer of the billing area: the totals rules and the HTML of the drawer. */
import { formatDay, todayIso } from '#dates';
import { banner, button, drawer, escapeHtml } from '#kit';
import { formatMoney, percentOf, sumMinor } from '#money';

import { filterHref } from '../app/routes.js';
import { getInvoice } from '../services/billing.js';

import { invoiceStatus, knownFilter, lateNote } from './invoice-list.js';

/** The id of the drawer element. */
const DRAWER_ID = 'invoice-drawer';

/** The columns of the line table, with the title of each one. */
const LINE_COLUMNS = [
  ['description', 'Item'],
  ['quantity', 'Qty'],
  ['unit', 'Unit price'],
  ['line-total', 'Total'],
];

/** Returns the sum of the line totals of an invoice. */
function subtotalOf(invoice) {
  return sumMinor(invoice.lines.map((line) => line.quantity * line.unitMinor));
}

/** Returns the five amounts of the totals block of an invoice. The balance is never negative. */
export function invoiceTotals(invoice) {
  const subtotalMinor = subtotalOf(invoice);
  const taxMinor = percentOf(subtotalMinor, invoice.taxRateBps);
  const totalMinor = invoice.totalMinor;
  const paidMinor = sumMinor(invoice.payments.map((payment) => payment.amountMinor));
  return { subtotalMinor, taxMinor, totalMinor, paidMinor, balanceMinor: Math.max(0, totalMinor - paidMinor) };
}

/** Tells if the Record payment button of an invoice is enabled. */
export function canRecordPayment(invoice) {
  return invoice.status === 'open' && invoiceTotals(invoice).balanceMinor > 0;
}

/** Returns the label of the tax row for a rate in basis points. The rate has no zero at its end. */
export function taxLabel(rateBps) {
  const whole = Math.trunc(rateBps / 100);
  const fraction = String(rateBps % 100).padStart(2, '0').replace(/0+$/, '');
  return `Tax (${whole}${fraction === '' ? '' : `.${fraction}`}%)`;
}

/** Returns the details block: the customer, the issue date and the due date. */
function renderDetails(invoice) {
  const entries = [
    ['Customer', 'customer', escapeHtml(invoice.customer)],
    ['Issued', 'issued', formatDay(invoice.issuedOn)],
    ['Due', 'due', formatDay(invoice.dueOn)],
  ];
  const items = entries.map(([title, field, value]) => `<div><dt>${title}</dt><dd data-field="${field}">${value}</dd></div>`);
  return `<dl class="invoice-detail__meta">${items.join('')}</dl>`;
}

/** Returns the line table of an invoice. */
function renderLines(invoice) {
  const titles = LINE_COLUMNS.map(([column, title]) => `<th scope="col" data-col="${column}">${title}</th>`);
  const rows = invoice.lines.map((line) => {
    const cells = [
      ['description', escapeHtml(line.description)],
      ['quantity', String(line.quantity)],
      ['unit', formatMoney(line.unitMinor, invoice.currency)],
      ['line-total', formatMoney(line.quantity * line.unitMinor, invoice.currency)],
    ];
    return `<tr>${cells.map(([column, value]) => `<td data-col="${column}">${value}</td>`).join('')}</tr>`;
  });
  return [
    '<table class="invoice-detail__lines" data-region="invoice-lines">',
    `<thead><tr>${titles.join('')}</tr></thead>`,
    `<tbody>${rows.join('')}</tbody>`,
    '</table>',
  ].join('');
}

/** Returns the totals block of an invoice. Only the balance of an overdue invoice has the danger tone. */
function renderTotals(invoice, overdue) {
  const totals = invoiceTotals(invoice);
  const rows = [
    ['subtotal', 'Subtotal', totals.subtotalMinor],
    ['tax', taxLabel(invoice.taxRateBps), totals.taxMinor],
    ['total', 'Total', totals.totalMinor],
    ['paid', 'Paid', totals.paidMinor],
    ['balance', 'Balance due', totals.balanceMinor],
  ];
  const items = rows.map(([key, title, amount]) => {
    const tone = key === 'balance' && overdue ? ' class="invoice-detail__amount--danger"' : '';
    return `<div data-total="${key}"><dt>${title}</dt><dd${tone}>${formatMoney(amount, invoice.currency)}</dd></div>`;
  });
  return `<dl class="invoice-detail__totals">${items.join('')}</dl>`;
}

/** Returns the HTML of the drawer of one invoice. An id of no invoice gives the not-found drawer. */
export function renderInvoiceDrawer(invoiceId, options = {}) {
  const { today = todayIso() } = options;
  const closeHref = filterHref(knownFilter(options.filter));
  const invoice = getInvoice(invoiceId);
  if (invoice === null) {
    return drawer({
      id: DRAWER_ID,
      title: 'Invoice not found',
      body: '<p class="invoice-detail__not-found" data-state="not-found">This invoice does not exist.</p>',
      closeHref,
    });
  }
  const status = invoiceStatus(invoice, today);
  const overdue = status === 'overdue';
  const content = [
    overdue ? banner({ tone: 'danger', text: lateNote(invoice, today) }) : '',
    renderDetails(invoice),
    renderLines(invoice),
    renderTotals(invoice, overdue),
  ].join('');
  const footer = [
    button({ label: 'Download PDF' }),
    button({ label: 'Record payment', variant: 'primary', disabled: !canRecordPayment(invoice) }),
  ].join('');
  const body = `<div class="invoice-detail" data-region="invoice-detail" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${status}">${content}</div>`;
  return drawer({ id: DRAWER_ID, title: `Invoice ${invoice.number}`, body, footer, closeHref });
}
