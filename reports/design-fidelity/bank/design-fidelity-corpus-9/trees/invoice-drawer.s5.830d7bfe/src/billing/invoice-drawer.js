/** The invoice drawer of the billing area: the totals rules and the HTML of the drawer. */
import { todayIso, formatDay } from '#dates';
import { banner, button, drawer, escapeHtml } from '#kit';
import { formatMoney, percentOf, sumMinor } from '#money';

import { filterHref } from '../app/routes.js';
import { getInvoice } from '../services/billing.js';

import { invoiceStatus, knownFilter, lateNote } from './invoice-list.js';

/** The id of the drawer element. */
const DRAWER_ID = 'invoice-drawer';

/** The columns of the line table: the key, the title and the side of the text. */
const LINE_COLUMNS = [
  ['description', 'Item', 'left'],
  ['quantity', 'Qty', 'right'],
  ['unit', 'Unit price', 'right'],
  ['line-total', 'Total', 'right'],
];

/** Returns the total of one line in minor units. */
function lineTotal(line) {
  return line.quantity * line.unitMinor;
}

/** Returns the five amounts of the totals block of an invoice. */
export function invoiceTotals(invoice) {
  const subtotalMinor = sumMinor(invoice.lines.map(lineTotal));
  const taxMinor = percentOf(subtotalMinor, invoice.taxRateBps);
  const totalMinor = subtotalMinor + taxMinor;
  const paidMinor = sumMinor(invoice.payments.map((payment) => payment.amountMinor));
  return { subtotalMinor, taxMinor, totalMinor, paidMinor, balanceMinor: totalMinor - paidMinor };
}

/** Tells if the Record payment button of an invoice is enabled. */
export function canRecordPayment(invoice) {
  return invoice.status === 'open' && invoiceTotals(invoice).balanceMinor > 0;
}

/** Returns the label of the tax row for a rate in basis points. */
export function taxLabel(rateBps) {
  const whole = Math.trunc(rateBps / 100);
  const fraction = String(rateBps % 100).padStart(2, '0').replace(/0+$/, '');
  return `Tax (${fraction === '' ? whole : `${whole}.${fraction}`}%)`;
}

/** Returns the line table of an invoice. */
function renderLines(invoice) {
  const head = LINE_COLUMNS.map(([key, title, side]) => `<th scope="col" data-col="${key}" data-align="${side}">${title}</th>`);
  const rows = invoice.lines.map((line) => {
    const cells = [
      ['description', escapeHtml(line.description), 'left'],
      ['quantity', line.quantity, 'right'],
      ['unit', formatMoney(line.unitMinor, invoice.currency), 'right'],
      ['line-total', formatMoney(lineTotal(line), invoice.currency), 'right'],
    ];
    return `<tr>${cells.map(([key, text, side]) => `<td data-col="${key}" data-align="${side}">${text}</td>`).join('')}</tr>`;
  });
  return [
    '<table class="invoice-drawer__lines" data-region="invoice-lines">',
    `<thead><tr>${head.join('')}</tr></thead>`,
    `<tbody>${rows.join('')}</tbody>`,
    '</table>',
  ].join('');
}

/** Returns the totals block of an invoice. */
function renderTotals(invoice) {
  const totals = invoiceTotals(invoice);
  const money = (minor) => formatMoney(minor, invoice.currency);
  const rows = [
    ['subtotal', 'Subtotal', totals.subtotalMinor],
    ['tax', taxLabel(invoice.taxRateBps), totals.taxMinor],
    ['total', 'Total', totals.totalMinor],
    ['paid', 'Paid', totals.paidMinor],
    ['balance', 'Balance due', totals.balanceMinor],
  ];
  const html = rows.map(([key, label, minor]) => {
    const due = key === 'balance' && minor > 0 ? ' class="invoice-drawer__due"' : '';
    return `<div data-total="${key}"><dt>${escapeHtml(label)}</dt><dd${due}>${money(minor)}</dd></div>`;
  });
  return `<dl class="invoice-drawer__totals">${html.join('')}</dl>`;
}

/** Returns the details block: the customer, the issue date and the due date. */
function renderDetails(invoice) {
  const entries = [
    ['customer', 'Customer', escapeHtml(invoice.customer)],
    ['issued', 'Issued', formatDay(invoice.issuedOn)],
    ['due', 'Due', formatDay(invoice.dueOn)],
  ];
  return `<dl class="invoice-drawer__details">${entries.map(([key, label, value]) => `<div><dt>${label}</dt><dd data-field="${key}">${value}</dd></div>`).join('')}</dl>`;
}

/** Returns the footer buttons of an invoice. */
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
  const note = lateNote(invoice, today);
  const body = [
    `<div class="invoice-drawer__content" data-region="invoice-detail" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${invoiceStatus(invoice, today)}">`,
    note === '' ? '' : banner({ tone: 'danger', text: note }),
    renderDetails(invoice),
    renderLines(invoice),
    renderTotals(invoice),
    '</div>',
  ].join('');
  return drawer({ id: DRAWER_ID, title: `Invoice ${invoice.number}`, body, footer: renderFooter(invoice), closeHref });
}
