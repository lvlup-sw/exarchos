/** The invoice drawer of the billing area: the totals rules and the HTML of the drawer. */
import { todayIso, formatDay } from '#dates';
import { banner, button, drawer, escapeHtml } from '#kit';
import { formatMoney, percentOf, sumMinor } from '#money';

import { filterHref } from '../app/routes.js';
import { getInvoice } from '../services/billing.js';

import { invoiceStatus, knownFilter, lateNote } from './invoice-list.js';

/** The columns of the line table, with the title of each one and the side of its text. */
const LINE_COLUMNS = [
  ['description', 'Item', false],
  ['quantity', 'Qty', true],
  ['unit', 'Unit price', true],
  ['line-total', 'Total', true],
];

/** Returns the five amounts of the totals block of an invoice. */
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

/** Returns the label of the tax row for a rate in basis points. */
export function taxLabel(rateBps) {
  const whole = Math.trunc(rateBps / 100);
  const hundredths = String(rateBps % 100).padStart(2, '0').replace(/0+$/, '');
  return `Tax (${whole}${hundredths === '' ? '' : `.${hundredths}`}%)`;
}

/** Returns the line table of an invoice. */
function renderLines(invoice) {
  const side = (right) => (right ? ' class="invoice-drawer__num"' : '');
  const head = LINE_COLUMNS.map(([column, title, right]) => `<th scope="col" data-col="${column}"${side(right)}>${title}</th>`);
  const rows = invoice.lines.map((line) => {
    const cells = [
      escapeHtml(line.description),
      String(line.quantity),
      formatMoney(line.unitMinor, invoice.currency),
      formatMoney(line.quantity * line.unitMinor, invoice.currency),
    ];
    const tds = LINE_COLUMNS.map(([column, , right], index) => `<td data-col="${column}"${side(right)}>${cells[index]}</td>`);
    return `<tr>${tds.join('')}</tr>`;
  });
  return [
    '<table class="invoice-drawer__lines" data-region="invoice-lines">',
    `<thead><tr>${head.join('')}</tr></thead>`,
    `<tbody>${rows.join('')}</tbody>`,
    '</table>',
  ].join('');
}

/** Returns the totals block of an invoice. */
function renderTotals(invoice, late) {
  const totals = invoiceTotals(invoice);
  const money = (minor) => formatMoney(minor, invoice.currency);
  const rows = [
    ['subtotal', 'Subtotal', money(totals.subtotalMinor), ''],
    ['tax', taxLabel(invoice.taxRateBps), money(totals.taxMinor), ''],
    ['total', 'Total', money(totals.totalMinor), ''],
    ['paid', 'Paid', money(totals.paidMinor), ''],
    ['balance', 'Balance due', money(totals.balanceMinor), late ? ' invoice-drawer__total--late' : ''],
  ].map(([key, label, amount, extra]) => {
    const balance = key === 'balance' ? ' invoice-drawer__total--balance' : '';
    return `<div class="invoice-drawer__total${balance}${extra}" data-total="${key}"><dt>${label}</dt><dd>${amount}</dd></div>`;
  });
  return `<dl class="invoice-drawer__totals">${rows.join('')}</dl>`;
}

/** Returns the details of an invoice: the customer, the issue date and the due date. */
function renderDetails(invoice) {
  const fields = [
    ['customer', 'Customer', escapeHtml(invoice.customer)],
    ['issued', 'Issued', formatDay(invoice.issuedOn)],
    ['due', 'Due', formatDay(invoice.dueOn)],
  ].map(([key, label, value]) => `<div><dt>${label}</dt><dd data-field="${key}">${value}</dd></div>`);
  return `<dl class="invoice-drawer__details">${fields.join('')}</dl>`;
}

/** Returns the HTML of the drawer of one invoice. */
export function renderInvoiceDrawer(invoiceId, options = {}) {
  const { today = todayIso() } = options;
  const filter = knownFilter(options.filter);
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
    `<div class="invoice-drawer" data-region="invoice-detail" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${status}">`,
    note === '' ? '' : banner({ tone: 'danger', text: note }),
    renderDetails(invoice),
    renderLines(invoice),
    renderTotals(invoice, note !== ''),
    '</div>',
  ].join('');
  const footer = [
    button({ label: 'Download PDF', variant: 'secondary' }),
    button({ label: 'Record payment', variant: 'primary', disabled: !canRecordPayment(invoice) }),
  ].join('');
  return drawer({ id: 'invoice-drawer', title: `Invoice ${invoice.number}`, body, footer, closeHref });
}
