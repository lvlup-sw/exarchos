/** The invoice drawer of the billing area: the totals, the Record payment rule and the HTML. */
import { daysBetween, formatDay, todayIso } from '#dates';
import { banner, button, drawer, escapeHtml } from '#kit';
import { formatMoney, percentOf, sumMinor } from '#money';

import { filterHref } from '../app/routes.js';
import { getInvoice } from '../services/billing.js';

import { invoiceStatus, lateNote } from './invoice-list.js';

/** The columns of the line table, with the title of each one. */
const LINE_COLUMNS = [
  ['description', 'Item'],
  ['quantity', 'Qty'],
  ['unit', 'Unit price'],
  ['line-total', 'Total'],
];

/** Returns the total of one line. */
function lineTotal(line) {
  return line.quantity * line.unitMinor;
}

/** Returns the five amounts of the totals block of an invoice. The balance is never below 0. */
export function invoiceTotals(invoice) {
  const subtotalMinor = sumMinor(invoice.lines.map(lineTotal));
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
  const percent = (rateBps / 100).toFixed(2).replace(/\.?0+$/, '');
  return `Tax (${percent}%)`;
}

/** Returns the line table of an invoice. */
function renderLines(invoice) {
  const head = LINE_COLUMNS.map(([column, title]) => `<th scope="col" data-col="${column}">${title}</th>`).join('');
  const rows = invoice.lines.map((line) => {
    const cells = [
      ['description', escapeHtml(line.description)],
      ['quantity', String(line.quantity)],
      ['unit', formatMoney(line.unitMinor, invoice.currency)],
      ['line-total', formatMoney(lineTotal(line), invoice.currency)],
    ];
    return `<tr>${cells.map(([column, text]) => `<td data-col="${column}">${text}</td>`).join('')}</tr>`;
  });
  return [
    '<table class="invoice-drawer__lines" data-region="invoice-lines">',
    `<thead><tr>${head}</tr></thead>`,
    `<tbody>${rows.join('')}</tbody>`,
    '</table>',
  ].join('');
}

/** The count of days before the due day in which an open invoice with a balance shows the warning colour. */
const DUE_SOON_DAYS = 7;

/** Tells if an open invoice with a balance falls due within the next days, the due day included. */
function isDueSoon(invoice, balanceMinor, today) {
  if (invoice.status !== 'open' || balanceMinor <= 0) return false;
  const days = daysBetween(today, invoice.dueOn);
  return days >= 0 && days <= DUE_SOON_DAYS;
}

/** Returns the totals block of an invoice. The balance of an overdue invoice has the danger colour and one that falls due soon has the warning colour. */
function renderTotals(invoice, status, today) {
  const totals = invoiceTotals(invoice);
  const money = (minor) => formatMoney(minor, invoice.currency);
  const row = (key, label, minor, className = '') => {
    const cls = className === '' ? '' : ` class="${className}"`;
    return `<div data-total="${key}"${cls}><dt>${label}</dt><dd>${money(minor)}</dd></div>`;
  };
  let due = '';
  if (status === 'overdue') due = 'invoice-drawer__due';
  else if (isDueSoon(invoice, totals.balanceMinor, today)) due = 'invoice-drawer__soon';
  const balance = `<div data-total="balance" class="invoice-drawer__balance"><dt>Balance due</dt><dd class="${due}">${money(totals.balanceMinor)}</dd></div>`;
  return [
    '<dl class="invoice-drawer__totals">',
    row('subtotal', 'Subtotal', totals.subtotalMinor),
    row('tax', taxLabel(invoice.taxRateBps), totals.taxMinor),
    row('total', 'Total', totals.totalMinor),
    row('paid', 'Paid', totals.paidMinor),
    balance,
    '</dl>',
  ].join('');
}

/** Returns the details of an invoice: the customer, the issue date and the due date. */
function renderDetails(invoice) {
  const field = (key, label, value) => `<div><dt>${label}</dt><dd data-field="${key}">${value}</dd></div>`;
  return [
    '<dl class="invoice-drawer__details">',
    field('customer', 'Customer', escapeHtml(invoice.customer)),
    field('issued', 'Issued', formatDay(invoice.issuedOn)),
    field('due', 'Due', formatDay(invoice.dueOn)),
    '</dl>',
  ].join('');
}

/** Returns the HTML of the drawer of one invoice. */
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
    renderTotals(invoice, status, today),
    '</div>',
  ].join('');
  const footer = [
    button({ label: 'Download PDF', variant: 'secondary' }),
    button({ label: 'Record payment', variant: 'primary', disabled: !canRecordPayment(invoice) }),
  ].join('');
  return drawer({ id: 'invoice-drawer', title: `Invoice ${invoice.number}`, body, footer, closeHref });
}
