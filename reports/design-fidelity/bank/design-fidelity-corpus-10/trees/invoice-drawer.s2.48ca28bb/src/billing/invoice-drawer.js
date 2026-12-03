/** The invoice drawer of the billing area: the totals, the button rule and the HTML. */
import { formatDay, todayIso } from '#dates';
import { banner, button, drawer, escapeHtml } from '#kit';
import { formatMoney, percentOf, sumMinor } from '#money';

import { filterHref } from '../app/routes.js';
import { getInvoice } from '../services/billing.js';

import { invoiceStatus, knownFilter, lateNote } from './invoice-list.js';

/** The id of the drawer element. */
const DRAWER_ID = 'invoice-drawer';

/** The columns of the line table: the key, the title and the alignment. */
const LINE_COLUMNS = [
  ['description', 'Item', false],
  ['quantity', 'Qty', true],
  ['unit', 'Unit price', true],
  ['line-total', 'Total', true],
];

/** Returns the five amounts of the totals block of an invoice. The balance is never below 0. */
export function invoiceTotals(invoice) {
  const subtotalMinor = sumMinor(invoice.lines.map((line) => line.quantity * line.unitMinor));
  const taxMinor = percentOf(subtotalMinor, invoice.taxRateBps);
  const { totalMinor, paidMinor } = invoice;
  return { subtotalMinor, taxMinor, totalMinor, paidMinor, balanceMinor: Math.max(0, totalMinor - paidMinor) };
}

/** Tells if the Record payment button of an invoice is enabled. */
export function canRecordPayment(invoice) {
  return invoice.status === 'open' && invoiceTotals(invoice).balanceMinor > 0;
}

/** Returns the label of the tax row for a rate in basis points. */
export function taxLabel(rateBps) {
  return `Tax (${String(Number((rateBps / 100).toFixed(2)))}%)`;
}

/** Returns one cell of the line table. */
function cell(tag, column, align, content) {
  const scope = tag === 'th' ? ' scope="col"' : '';
  const cls = align ? ' class="invoice-detail__num"' : '';
  return `<${tag}${scope}${cls} data-col="${column}">${content}</${tag}>`;
}

/** Returns the line table of an invoice. */
function renderLines(invoice) {
  const head = LINE_COLUMNS.map(([column, title, align]) => cell('th', column, align, title)).join('');
  const rows = invoice.lines.map((line) => {
    const values = {
      description: escapeHtml(line.description),
      quantity: escapeHtml(line.quantity),
      unit: formatMoney(line.unitMinor, invoice.currency),
      'line-total': formatMoney(line.quantity * line.unitMinor, invoice.currency),
    };
    return `<tr>${LINE_COLUMNS.map(([column, , align]) => cell('td', column, align, values[column])).join('')}</tr>`;
  });
  return [
    '<table class="invoice-detail__lines" data-region="invoice-lines">',
    `<thead><tr>${head}</tr></thead>`,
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
  const items = rows.map(([key, label, minor]) => `<div data-total="${key}"><dt>${escapeHtml(label)}</dt><dd>${money(minor)}</dd></div>`);
  return `<dl class="invoice-detail__totals">${items.join('')}</dl>`;
}

/** Returns the details block of an invoice. */
function renderDetails(invoice) {
  const fields = [
    ['customer', 'Customer', escapeHtml(invoice.customer)],
    ['issued', 'Issued', formatDay(invoice.issuedOn)],
    ['due', 'Due', formatDay(invoice.dueOn)],
  ];
  const items = fields.map(([key, label, value]) => `<div><dt>${label}</dt><dd data-field="${key}">${value}</dd></div>`);
  return `<dl class="invoice-detail__details">${items.join('')}</dl>`;
}

/** Returns the HTML of the drawer of one invoice. */
export function renderInvoiceDrawer(invoiceId, options = {}) {
  const { today = todayIso() } = options;
  const closeHref = filterHref(knownFilter(options.filter));
  const invoice = getInvoice(invoiceId);
  if (invoice === null) {
    return drawer({
      id: DRAWER_ID,
      title: 'Invoice not found',
      body: '<p class="invoice-detail__missing" data-state="not-found">This invoice does not exist.</p>',
      closeHref,
    });
  }
  const status = invoiceStatus(invoice, today);
  const note = lateNote(invoice, today);
  const body = [
    `<div class="invoice-detail" data-region="invoice-detail" data-invoice-id="${escapeHtml(invoice.id)}" data-status="${status}">`,
    note === '' ? '' : banner({ tone: 'danger', text: note }),
    renderDetails(invoice),
    renderLines(invoice),
    renderTotals(invoice),
    '</div>',
  ].join('');
  const footer = [
    button({ label: 'Download PDF', variant: 'secondary' }),
    button({ label: 'Record payment', variant: 'primary', disabled: !canRecordPayment(invoice) }),
  ].join('');
  return drawer({ id: DRAWER_ID, title: `Invoice ${invoice.number}`, body, footer, closeHref });
}
