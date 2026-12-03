/** The invoice drawer of the billing area: the totals rules and the HTML of the drawer. */
import { formatDay, todayIso } from '#dates';
import { banner, button, drawer, escapeHtml } from '#kit';
import { formatMoney, percentOf, sumMinor } from '#money';

import { filterHref } from '../app/routes.js';
import { getInvoice } from '../services/billing.js';

import { invoiceStatus, lateNote } from './invoice-list.js';

/** The rows of the totals block, in order. */
const TOTAL_ROWS = [
  ['subtotal', 'Subtotal'],
  ['tax', null],
  ['total', 'Total'],
  ['paid', 'Paid'],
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

/** Returns the label of the tax row for a rate in basis points. */
export function taxLabel(rateBps) {
  return `Tax (${Number((rateBps / 100).toFixed(2))}%)`;
}

/** Returns the block of the customer and the two dates. */
function renderDetails(invoice) {
  const entries = [
    ['customer', 'Customer', escapeHtml(invoice.customer)],
    ['issued', 'Issued', formatDay(invoice.issuedOn)],
    ['due', 'Due', formatDay(invoice.dueOn)],
  ];
  const items = entries.map(([field, label, value]) => `<div><dt>${label}</dt><dd data-field="${field}">${value}</dd></div>`);
  return `<dl class="invoice-drawer__details">${items.join('')}</dl>`;
}

/** Returns the table of the lines of an invoice. */
function renderLines(invoice) {
  const columns = [
    ['description', 'Item'],
    ['quantity', 'Qty'],
    ['unit', 'Unit price'],
    ['line-total', 'Total'],
  ];
  const head = columns.map(([col, title]) => `<th scope="col" data-col="${col}">${title}</th>`).join('');
  const rows = invoice.lines.map((line) => [
    '<tr>',
    `<td data-col="description">${escapeHtml(line.description)}</td>`,
    `<td data-col="quantity">${line.quantity}</td>`,
    `<td data-col="unit">${formatMoney(line.unitMinor, invoice.currency)}</td>`,
    `<td data-col="line-total">${formatMoney(line.quantity * line.unitMinor, invoice.currency)}</td>`,
    '</tr>',
  ].join(''));
  return `<table class="invoice-drawer__lines" data-region="invoice-lines"><thead><tr>${head}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
}

/** Returns the totals block of an invoice. */
function renderTotals(invoice, overdue) {
  const totals = invoiceTotals(invoice);
  const rows = TOTAL_ROWS.map(([key, label]) => {
    const text = key === 'tax' ? taxLabel(invoice.taxRateBps) : label;
    return `<div data-total="${key}"><dt>${text}</dt><dd>${formatMoney(totals[`${key}Minor`], invoice.currency)}</dd></div>`;
  });
  const late = overdue && totals.balanceMinor > 0 ? ' class="invoice-drawer__due"' : '';
  rows.push(`<div class="invoice-drawer__balance" data-total="balance"><dt>Balance due</dt><dd${late}>${formatMoney(totals.balanceMinor, invoice.currency)}</dd></div>`);
  return `<dl class="invoice-drawer__totals">${rows.join('')}</dl>`;
}

/** Returns the HTML of the drawer of one invoice. */
export function renderInvoiceDrawer(invoiceId, options = {}) {
  const { today = todayIso(), filter = 'all' } = options;
  const closeHref = filterHref(filter);
  const invoice = getInvoice(invoiceId);
  if (invoice === null) {
    const body = '<p class="invoice-drawer__missing" data-state="not-found">This invoice does not exist.</p>';
    return drawer({ id: 'invoice-drawer', title: 'Invoice not found', body, closeHref });
  }
  const status = invoiceStatus(invoice, today);
  const overdue = status === 'overdue';
  const parts = [
    overdue ? banner({ tone: 'danger', text: lateNote(invoice, today) }) : '',
    renderDetails(invoice),
    renderLines(invoice),
    renderTotals(invoice, overdue),
  ];
  const body = `<div class="invoice-drawer" data-region="invoice-detail" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${status}">${parts.join('')}</div>`;
  const footer = [button({ label: 'Download PDF' }), button({ label: 'Record payment', variant: 'primary', disabled: !canRecordPayment(invoice) })].join('');
  return drawer({ id: 'invoice-drawer', title: `Invoice ${invoice.number}`, body, footer, closeHref });
}
