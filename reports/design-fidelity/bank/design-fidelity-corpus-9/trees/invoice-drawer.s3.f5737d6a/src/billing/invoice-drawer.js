/** The invoice drawer of the billing area: the amounts of one invoice and the HTML of the drawer. */
import { formatDay, todayIso } from '#dates';
import { banner, button, drawer, escapeHtml } from '#kit';
import { formatMoney, percentOf, sumMinor } from '#money';

import { filterHref } from '../app/routes.js';
import { getInvoice } from '../services/billing.js';

import { invoiceStatus, knownFilter, lateNote } from './invoice-list.js';

/** The id of the drawer element. The rules of `billing.css` give the drawer its width by this id. */
const DRAWER_ID = 'invoice-drawer';

/** The columns of the line table, with the title of each one. */
const LINE_COLUMNS = [
  ['description', 'Item'],
  ['quantity', 'Qty'],
  ['unit', 'Unit price'],
  ['line-total', 'Total'],
];

/** The count of basis points in one percent. */
const BPS_PER_PERCENT = 100;

/**
 * Returns the five amounts of the totals block of an invoice. The tax is taken one time on the
 * subtotal. The balance is the total less the payments, and it is never below 0.
 */
export function invoiceTotals(invoice) {
  const subtotalMinor = sumMinor(invoice.lines.map((line) => line.quantity * line.unitMinor));
  const taxMinor = percentOf(subtotalMinor, invoice.taxRateBps);
  const totalMinor = subtotalMinor + taxMinor;
  const paidMinor = sumMinor(invoice.payments.map((payment) => payment.amountMinor));
  const balanceMinor = Math.max(0, totalMinor - paidMinor);
  return { subtotalMinor, taxMinor, totalMinor, paidMinor, balanceMinor };
}

/** Tells if the Record payment button of an invoice is enabled. Only an open invoice with a balance due above 0 takes a payment. */
export function canRecordPayment(invoice) {
  return invoice.status === 'open' && invoiceTotals(invoice).balanceMinor > 0;
}

/** Returns the label of the tax row for a rate in basis points. The rate has no zero at its end. */
export function taxLabel(rateBps) {
  const whole = Math.trunc(rateBps / BPS_PER_PERCENT);
  const fraction = String(rateBps % BPS_PER_PERCENT).padStart(2, '0').replace(/0+$/, '');
  return `Tax (${fraction === '' ? whole : `${whole}.${fraction}`}%)`;
}

/** Returns one term of the details and its value. `field` is the hook of the value. */
function renderField(field, term, value) {
  return `<div class="invoice-detail__field"><dt>${term}</dt><dd data-field="${field}">${escapeHtml(value)}</dd></div>`;
}

/** Returns the details of an invoice: the customer, the issue date and the due date. */
function renderFields(invoice) {
  return [
    '<dl class="invoice-detail__fields">',
    renderField('customer', 'Customer', invoice.customer),
    renderField('issued', 'Issued', formatDay(invoice.issuedOn)),
    renderField('due', 'Due', formatDay(invoice.dueOn)),
    '</dl>',
  ].join('');
}

/** Returns the row of one line of an invoice. */
function renderLine(line, currency) {
  const cells = {
    description: line.description,
    quantity: line.quantity,
    unit: formatMoney(line.unitMinor, currency),
    'line-total': formatMoney(line.quantity * line.unitMinor, currency),
  };
  return `<tr>${LINE_COLUMNS.map(([column]) => `<td data-col="${column}">${escapeHtml(cells[column])}</td>`).join('')}</tr>`;
}

/** Returns the line table of an invoice. */
function renderLines(invoice) {
  const titles = LINE_COLUMNS.map(([column, title]) => `<th scope="col" data-col="${column}">${title}</th>`);
  return [
    '<table class="invoice-detail__lines" data-region="invoice-lines">',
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
  ];
  const items = rows.map(
    ([name, term, minor]) =>
      `<div class="invoice-detail__total" data-total="${name}"><dt>${escapeHtml(term)}</dt><dd>${escapeHtml(formatMoney(minor, invoice.currency))}</dd></div>`,
  );
  return `<dl class="invoice-detail__totals">${items.join('')}</dl>`;
}

/** Returns the content of the drawer of an invoice on one day. An overdue invoice gets the late note first. */
function renderDetail(invoice, today) {
  const note = lateNote(invoice, today);
  return [
    `<div class="invoice-detail" data-region="invoice-detail" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${escapeHtml(invoiceStatus(invoice, today))}">`,
    note === '' ? '' : banner({ tone: 'danger', text: note }),
    renderFields(invoice),
    renderLines(invoice),
    renderTotals(invoice),
    '</div>',
  ].join('');
}

/** Returns the buttons of the drawer footer of an invoice. */
function renderActions(invoice) {
  return [
    button({ label: 'Download PDF', variant: 'secondary' }),
    button({ label: 'Record payment', variant: 'primary', disabled: !canRecordPayment(invoice) }),
  ].join('');
}

/**
 * Returns the HTML of the drawer of one invoice. `options.today` is the day that the drawer shows,
 * and the Close link goes to the address of `options.filter`. An id of no invoice gives a drawer
 * with a short text, no table and no button.
 */
export function renderInvoiceDrawer(invoiceId, options = {}) {
  const { today = todayIso() } = options;
  const closeHref = filterHref(knownFilter(options.filter));
  const invoice = getInvoice(invoiceId);
  if (invoice === null) {
    const body = '<p class="invoice-detail__missing" data-state="not-found">This invoice does not exist.</p>';
    return drawer({ id: DRAWER_ID, title: 'Invoice not found', body, closeHref });
  }
  return drawer({
    id: DRAWER_ID,
    title: `Invoice ${invoice.number}`,
    body: renderDetail(invoice, today),
    footer: renderActions(invoice),
    closeHref,
  });
}
