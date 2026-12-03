/** The invoice detail that the drawer and the invoice page share: the totals, the button rule and the detail blocks. */
import { formatDay } from '#dates';
import { banner, button, escapeHtml } from '#kit';
import { formatMoney, percentOf, sumMinor } from '#money';

import { invoiceStatus, lateNote } from './invoice-list.js';

/** The columns of the line table: the key, the title and the side of the text. */
const LINE_COLUMNS = [
  ['description', 'Item', 'left'],
  ['quantity', 'Qty', 'right'],
  ['unit', 'Unit price', 'right'],
  ['line-total', 'Total', 'right'],
];

/** Returns the total of one line of an invoice. */
function lineTotal(line) {
  return line.quantity * line.unitMinor;
}

/** Returns the five amounts of the totals block of an invoice. */
export function invoiceTotals(invoice) {
  const subtotalMinor = sumMinor(invoice.lines.map(lineTotal));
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
    ['Customer', 'customer', escapeHtml(invoice.customer)],
    ['Issued', 'issued', formatDay(invoice.issuedOn)],
    ['Due', 'due', formatDay(invoice.dueOn)],
  ];
  const items = entries.map(([title, field, value]) => `<div><dt>${title}</dt><dd data-field="${field}">${value}</dd></div>`);
  return `<dl class="invoice-detail__meta">${items.join('')}</dl>`;
}

/** Returns the line table of an invoice. */
function renderLines(invoice) {
  const heads = LINE_COLUMNS.map(([col, title, side]) => `<th scope="col" data-col="${col}" data-align="${side}">${title}</th>`);
  const rows = invoice.lines.map((line) => {
    const values = {
      description: escapeHtml(line.description),
      quantity: String(line.quantity),
      unit: formatMoney(line.unitMinor, invoice.currency),
      'line-total': formatMoney(lineTotal(line), invoice.currency),
    };
    const cells = LINE_COLUMNS.map(([col, , side]) => `<td data-col="${col}" data-align="${side}">${values[col]}</td>`);
    return `<tr>${cells.join('')}</tr>`;
  });
  return [
    '<table class="invoice-detail__lines" data-region="invoice-lines">',
    `<thead><tr>${heads.join('')}</tr></thead>`,
    `<tbody>${rows.join('')}</tbody>`,
    '</table>',
  ].join('');
}

/** Returns the totals block of an invoice. */
function renderTotals(invoice, status) {
  const totals = invoiceTotals(invoice);
  const money = (minor) => formatMoney(minor, invoice.currency);
  const row = (key, title, amount, attrs = '') => `<div data-total="${key}"${attrs}><dt>${title}</dt><dd${key === 'balance' && status === 'overdue' ? ' class="invoice-detail__due"' : ''}>${money(amount)}</dd></div>`;
  return [
    '<dl class="invoice-detail__totals">',
    row('subtotal', 'Subtotal', totals.subtotalMinor),
    row('tax', taxLabel(invoice.taxRateBps), totals.taxMinor),
    row('total', 'Total', totals.totalMinor),
    row('paid', 'Paid', totals.paidMinor),
    row('balance', 'Balance due', totals.balanceMinor, ' class="invoice-detail__balance"'),
    '</dl>',
  ].join('');
}

/** Returns the title of the drawer or the page for an invoice, or for an id of no invoice. */
export function invoiceTitle(invoice) {
  return invoice === null ? 'Invoice not found' : `Invoice ${invoice.number}`;
}

/** Returns the content of the detail of an invoice, or the not-found text when the invoice is null. */
export function renderInvoiceDetail(invoice, today) {
  if (invoice === null) return '<p class="invoice-detail__empty" data-state="not-found">This invoice does not exist.</p>';
  const status = invoiceStatus(invoice, today);
  const note = lateNote(invoice, today);
  return [
    `<div class="invoice-detail" data-region="invoice-detail" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${status}">`,
    note === '' ? '' : banner({ tone: 'danger', text: note }),
    renderDetails(invoice),
    renderLines(invoice),
    renderTotals(invoice, status),
    '</div>',
  ].filter(Boolean).join('');
}

/** Returns the two footer buttons of an invoice, or an empty text when the invoice is null. */
export function renderInvoiceActions(invoice) {
  if (invoice === null) return '';
  return [
    button({ label: 'Download PDF', variant: 'secondary' }),
    button({ label: 'Record payment', variant: 'primary', disabled: !canRecordPayment(invoice) }),
  ].join('');
}
