/** The invoice drawer of the billing area: the totals rules and the HTML of the drawer of one invoice. */
import { formatDay, todayIso } from '#dates';
import { banner, button, drawer, escapeHtml } from '#kit';
import { formatMoney, percentOf, sumMinor } from '#money';

import { filterHref } from '../app/routes.js';
import { getInvoice } from '../services/billing.js';

import { invoiceStatus, knownFilter, lateNote } from './invoice-list.js';

/** The id of the drawer element. */
const DRAWER_ID = 'invoice-drawer';

/** The columns of the line table: the hook, the title and the right alignment of each one. */
const LINE_COLUMNS = [
  ['description', 'Item', false],
  ['quantity', 'Qty', true],
  ['unit', 'Unit price', true],
  ['line-total', 'Total', true],
];

/** Returns the total of one line of an invoice. */
function lineTotal(line) {
  return line.quantity * line.unitMinor;
}

/** Returns the five amounts of the totals block of an invoice. The tax is taken one time on the subtotal, and the balance is never below 0. */
export function invoiceTotals(invoice) {
  const subtotalMinor = sumMinor(invoice.lines.map(lineTotal));
  const taxMinor = percentOf(subtotalMinor, invoice.taxRateBps);
  const totalMinor = subtotalMinor + taxMinor;
  const paidMinor = invoice.paidMinor;
  const balanceMinor = Math.max(0, totalMinor - paidMinor);
  return { subtotalMinor, taxMinor, totalMinor, paidMinor, balanceMinor };
}

/** Tells if the Record payment button of an invoice is enabled: an open invoice with a balance due above 0. */
export function canRecordPayment(invoice) {
  return invoice.status === 'open' && invoiceTotals(invoice).balanceMinor > 0;
}

/** Returns the label of the tax row for a rate in basis points, with no zero at the end of the rate. */
export function taxLabel(rateBps) {
  const whole = Math.trunc(rateBps / 100);
  const fraction = String(Math.abs(rateBps % 100)).padStart(2, '0').replace(/0+$/, '');
  return `Tax (${whole}${fraction === '' ? '' : `.${fraction}`}%)`;
}

/** Returns one term and its value of the details list. */
function detail(field, term, value) {
  return `<div class="invoice-drawer__detail"><dt>${term}</dt><dd data-field="${field}">${escapeHtml(value)}</dd></div>`;
}

/** Returns the class attribute of a cell of the line table. */
function cellClass(right) {
  return right ? ' class="invoice-drawer__num"' : '';
}

/** Returns the line table of an invoice. */
function renderLines(invoice) {
  const head = LINE_COLUMNS.map(([column, title, right]) => `<th scope="col" data-col="${column}"${cellClass(right)}>${title}</th>`);
  const rows = invoice.lines.map((line) => {
    const values = {
      description: escapeHtml(line.description),
      quantity: String(line.quantity),
      unit: formatMoney(line.unitMinor, invoice.currency),
      'line-total': formatMoney(lineTotal(line), invoice.currency),
    };
    const cells = LINE_COLUMNS.map(([column, , right]) => `<td data-col="${column}"${cellClass(right)}>${values[column]}</td>`);
    return `<tr>${cells.join('')}</tr>`;
  });
  return [
    '<table class="invoice-drawer__lines" data-region="invoice-lines">',
    `<thead><tr>${head.join('')}</tr></thead>`,
    `<tbody>${rows.join('')}</tbody>`,
    '</table>',
  ].join('');
}

/** Returns the totals block of an invoice. The amount is the last child of each row. */
function renderTotals(invoice, late) {
  const totals = invoiceTotals(invoice);
  const row = (key, term, minor, extra = '') =>
    `<div class="invoice-drawer__total${extra}" data-total="${key}"><dt>${term}</dt><dd>${formatMoney(minor, invoice.currency)}</dd></div>`;
  const balanceClass = late ? ' invoice-drawer__balance invoice-drawer__balance--late' : ' invoice-drawer__balance';
  return [
    '<dl class="invoice-drawer__totals">',
    row('subtotal', 'Subtotal', totals.subtotalMinor),
    row('tax', taxLabel(invoice.taxRateBps), totals.taxMinor),
    row('total', 'Total', totals.totalMinor),
    row('paid', 'Paid', totals.paidMinor),
    row('balance', 'Balance due', totals.balanceMinor, balanceClass),
    '</dl>',
  ].join('');
}

/** Returns the drawer for an id of no invoice: a title and a text, with no table and no button. */
function renderNotFound(closeHref) {
  const body = '<p class="invoice-drawer__missing" data-state="not-found">This invoice does not exist.</p>';
  return drawer({ id: DRAWER_ID, title: 'Invoice not found', body, closeHref });
}

/** Returns the HTML of the drawer of one invoice for `options.today` and `options.filter`. */
export function renderInvoiceDrawer(invoiceId, options = {}) {
  const { today = todayIso() } = options;
  const closeHref = filterHref(knownFilter(options.filter));
  const invoice = getInvoice(invoiceId);
  if (invoice === null) return renderNotFound(closeHref);
  const status = invoiceStatus(invoice, today);
  const note = lateNote(invoice, today);
  const body = [
    `<div class="invoice-drawer__content" data-region="invoice-detail" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${escapeHtml(status)}">`,
    note === '' ? '' : banner({ tone: 'danger', text: note }),
    '<dl class="invoice-drawer__details">',
    detail('customer', 'Customer', invoice.customer),
    detail('issued', 'Issued', formatDay(invoice.issuedOn)),
    detail('due', 'Due', formatDay(invoice.dueOn)),
    '</dl>',
    renderLines(invoice),
    renderTotals(invoice, note !== ''),
    '</div>',
  ].join('');
  const footer = [
    button({ label: 'Download PDF', variant: 'secondary' }),
    button({ label: 'Record payment', variant: 'primary', disabled: !canRecordPayment(invoice) }),
  ].join('');
  return drawer({ id: DRAWER_ID, title: `Invoice ${invoice.number}`, body, footer, closeHref });
}
