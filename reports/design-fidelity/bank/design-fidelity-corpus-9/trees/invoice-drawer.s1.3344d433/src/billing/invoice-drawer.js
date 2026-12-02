/** The invoice drawer of the billing area: the amounts of one invoice and the HTML of the drawer. */
import { formatDay, todayIso } from '#dates';
import { banner, button, drawer, escapeHtml } from '#kit';
import { formatMoney, percentOf, sumMinor } from '#money';

import { filterHref } from '../app/routes.js';
import { classNames } from '../lib/html.js';
import { getInvoice } from '../services/billing.js';

import { invoiceStatus, knownFilter, lateNote } from './invoice-list.js';

/** The id of the drawer element. */
const DRAWER_ID = 'invoice-drawer';

/** The count of basis points in one percent. */
const BPS_PER_PERCENT = 100;

/** The columns of the line table, with the title of each one. */
const LINE_COLUMNS = [
  ['description', 'Item'],
  ['quantity', 'Qty'],
  ['unit', 'Unit price'],
  ['line-total', 'Total'],
];

/** Returns the amount of one line: the quantity times the unit price. */
function lineTotal(line) {
  return line.quantity * line.unitMinor;
}

/**
 * Returns the five amounts of the totals block of an invoice.
 * The tax is taken one time on the subtotal. The balance is never below 0.
 */
export function invoiceTotals(invoice) {
  const subtotalMinor = sumMinor(invoice.lines.map(lineTotal));
  const taxMinor = percentOf(subtotalMinor, invoice.taxRateBps);
  const totalMinor = subtotalMinor + taxMinor;
  const paidMinor = invoice.paidMinor ?? sumMinor(invoice.payments.map((payment) => payment.amountMinor));
  const balanceMinor = Math.max(0, totalMinor - paidMinor);
  return { subtotalMinor, taxMinor, totalMinor, paidMinor, balanceMinor };
}

/** Tells if the Record payment button of an invoice is enabled. Only an open invoice with a balance above 0 enables it. */
export function canRecordPayment(invoice) {
  return invoice.status === 'open' && invoiceTotals(invoice).balanceMinor > 0;
}

/** Returns the label of the tax row for a rate in basis points. The rate has no zero at its end. */
export function taxLabel(rateBps) {
  const whole = Math.trunc(rateBps / BPS_PER_PERCENT);
  const fraction = String(rateBps % BPS_PER_PERCENT).padStart(2, '0').replace(/0+$/, '');
  return `Tax (${fraction === '' ? whole : `${whole}.${fraction}`}%)`;
}

/** Returns one term of the details and its value. The value carries the field hook. */
function renderField(field, term, value) {
  return `<div class="invoice-drawer__field"><dt>${term}</dt><dd data-field="${field}">${escapeHtml(value)}</dd></div>`;
}

/** Returns the details of an invoice: the customer, the issue date and the due date. */
function renderDetails(invoice) {
  return [
    '<dl class="invoice-drawer__details">',
    renderField('customer', 'Customer', invoice.customer),
    renderField('issued', 'Issued', formatDay(invoice.issuedOn)),
    renderField('due', 'Due', formatDay(invoice.dueOn)),
    '</dl>',
  ].join('');
}

/** Returns the row of one line of an invoice. */
function renderLine(line, currency) {
  const cells = {
    description: escapeHtml(line.description),
    quantity: escapeHtml(line.quantity),
    unit: formatMoney(line.unitMinor, currency),
    'line-total': formatMoney(lineTotal(line), currency),
  };
  return `<tr>${LINE_COLUMNS.map(([column]) => `<td data-col="${column}">${cells[column]}</td>`).join('')}</tr>`;
}

/** Returns the line table of an invoice. */
function renderLines(invoice) {
  const titles = LINE_COLUMNS.map(([column, title]) => `<th scope="col" data-col="${column}">${title}</th>`);
  return [
    '<table class="invoice-drawer__lines" data-region="invoice-lines">',
    `<thead><tr>${titles.join('')}</tr></thead>`,
    `<tbody>${invoice.lines.map((line) => renderLine(line, invoice.currency)).join('')}</tbody>`,
    '</table>',
  ].join('');
}

/** Returns the totals block of an invoice. The amount is the last child of each row. */
function renderTotals(invoice) {
  const totals = invoiceTotals(invoice);
  const rows = [
    ['subtotal', 'Subtotal', totals.subtotalMinor],
    ['tax', taxLabel(invoice.taxRateBps), totals.taxMinor],
    ['total', 'Total', totals.totalMinor],
    ['paid', 'Paid', totals.paidMinor],
    ['balance', 'Balance due', totals.balanceMinor],
  ].map(([name, label, minor]) => {
    const classes = classNames('invoice-drawer__total', name === 'balance' && 'invoice-drawer__total--balance');
    return `<div class="${classes}" data-total="${name}"><dt>${escapeHtml(label)}</dt><dd>${formatMoney(minor, invoice.currency)}</dd></div>`;
  });
  return `<dl class="invoice-drawer__totals">${rows.join('')}</dl>`;
}

/** Returns the content of the drawer of an invoice. An overdue invoice gets the late note in a banner first. */
function renderDetail(invoice, today) {
  const note = lateNote(invoice, today);
  return [
    `<div class="invoice-drawer" data-region="invoice-detail" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${escapeHtml(invoiceStatus(invoice, today))}">`,
    note === '' ? '' : banner({ tone: 'danger', text: note }),
    renderDetails(invoice),
    renderLines(invoice),
    renderTotals(invoice),
    '</div>',
  ].join('');
}

/** Returns the buttons of the drawer footer: the secondary button first, then the primary button. */
function renderFooter(invoice) {
  return [
    button({ label: 'Download PDF', variant: 'secondary' }),
    button({ label: 'Record payment', variant: 'primary', disabled: !canRecordPayment(invoice) }),
  ].join('');
}

/**
 * Returns the HTML of the drawer of one invoice. `options.today` is the day that the drawer shows.
 * `options.filter` is the status filter of the list, and the Close link keeps it.
 * An id of no invoice gives a drawer with a short text, and with no table and no button.
 */
export function renderInvoiceDrawer(invoiceId, options = {}) {
  const { today = todayIso() } = options;
  const closeHref = filterHref(knownFilter(options.filter));
  const invoice = getInvoice(invoiceId);
  if (invoice === null) {
    const body = '<p class="invoice-drawer__missing" data-state="not-found">This invoice does not exist.</p>';
    return drawer({ id: DRAWER_ID, title: 'Invoice not found', body, closeHref });
  }
  return drawer({
    id: DRAWER_ID,
    title: `Invoice ${invoice.number}`,
    body: renderDetail(invoice, today),
    footer: renderFooter(invoice),
    closeHref,
  });
}
