/** The invoice drawer of the billing area: the totals rules, the tax label and the HTML of the drawer. */
import { formatDay, todayIso } from '#dates';
import { banner, button, drawer, escapeHtml } from '#kit';
import { formatMoney, percentOf, sumMinor } from '#money';

import { drawerHref, filterHref } from '../app/routes.js';
import { getInvoice } from '../services/billing.js';

import { invoiceStatus, lateNote } from './invoice-list.js';

/** The id of the drawer element. */
const DRAWER_ID = 'invoice-drawer';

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
  const rate = (rateBps / 100).toFixed(2).replace(/\.?0+$/, '');
  return `Tax (${rate}%)`;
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

/** Returns the line table of an invoice. */
function renderLines(invoice) {
  const columns = [
    ['description', 'Item'],
    ['quantity', 'Qty'],
    ['unit', 'Unit price'],
    ['line-total', 'Total'],
  ];
  const head = columns.map(([column, title]) => `<th scope="col" data-col="${column}">${title}</th>`).join('');
  const rows = invoice.lines.map((line) => {
    const cells = [
      ['description', escapeHtml(line.description)],
      ['quantity', String(line.quantity)],
      ['unit', formatMoney(line.unitMinor, invoice.currency)],
      ['line-total', formatMoney(line.quantity * line.unitMinor, invoice.currency)],
    ];
    return `<tr>${cells.map(([column, value]) => `<td data-col="${column}">${value}</td>`).join('')}</tr>`;
  });
  return `<table class="invoice-drawer__lines" data-region="invoice-lines"><thead><tr>${head}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
}

/** Returns the totals block of an invoice. */
function renderTotals(invoice) {
  const totals = invoiceTotals(invoice);
  const money = (minor) => formatMoney(minor, invoice.currency);
  const rows = [
    ['subtotal', 'Subtotal', money(totals.subtotalMinor), ''],
    ['tax', taxLabel(invoice.taxRateBps), money(totals.taxMinor), ''],
    ['total', 'Total', money(totals.totalMinor), ''],
    ['paid', 'Paid', money(totals.paidMinor), ''],
    ['balance', 'Balance due', money(totals.balanceMinor), totals.balanceMinor > 0 ? ' class="invoice-drawer__due"' : ''],
  ];
  const items = rows.map(([key, title, amount, amountClass]) => `<div data-total="${key}"><dt>${title}</dt><dd${amountClass}>${amount}</dd></div>`);
  return `<dl class="invoice-drawer__totals">${items.join('')}</dl>`;
}

/** Returns the drawer of an id of no invoice. */
function renderNotFound(filter) {
  return drawer({
    id: DRAWER_ID,
    title: 'Invoice not found',
    body: '<p class="invoice-drawer__empty" data-state="not-found">This invoice does not exist.</p>',
    closeHref: filterHref(filter),
  });
}

/** Returns the HTML of the drawer of one invoice. */
export function renderInvoiceDrawer(invoiceId, options = {}) {
  const { today = todayIso(), filter = 'all' } = options;
  const invoice = getInvoice(invoiceId);
  if (invoice === null) return renderNotFound(filter);
  const note = lateNote(invoice, today);
  const body = [
    `<div class="invoice-drawer__content" data-region="invoice-detail" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${invoiceStatus(invoice, today)}">`,
    note === '' ? '' : banner({ tone: 'danger', text: note }),
    renderDetails(invoice),
    renderLines(invoice),
    renderTotals(invoice),
    '</div>',
  ].join('');
  const footer = button({ label: 'Download PDF' }) + button({ label: 'Record payment', variant: 'primary', disabled: !canRecordPayment(invoice) });
  return drawer({ id: DRAWER_ID, title: `Invoice ${invoice.number}`, body, footer, closeHref: filterHref(filter) });
}
