/** The totals block of an invoice: one list of rows and one generic renderer. */
import { formatMoney } from '#money';

import { invoiceTotals, taxLabel } from './invoice-drawer.js';
import { invoiceStatus } from './invoice-list.js';

/** The rows of the totals block: the field, the hook, the label, the row class and the class of the amount when overdue. */
const TOTAL_ROWS = [
  { field: 'subtotalMinor', hook: 'subtotal', label: () => 'Subtotal' },
  { field: 'taxMinor', hook: 'tax', label: (invoice) => taxLabel(invoice.taxRateBps) },
  { field: 'totalMinor', hook: 'total', label: () => 'Total' },
  { field: 'paidMinor', hook: 'paid', label: () => 'Paid' },
  { field: 'balanceMinor', hook: 'balance', label: () => 'Balance due', rowClass: 'invoice-detail__balance', overdueClass: 'invoice-detail__due' },
];

/** Returns the class attribute of an element, or an empty string. */
function classAttr(name) {
  return name ? ` class="${name}"` : '';
}

/** Returns the totals block of an invoice for a day. */
export function renderInvoiceTotals(invoice, today) {
  const totals = invoiceTotals(invoice);
  const overdue = invoiceStatus(invoice, today) === 'overdue';
  const rows = TOTAL_ROWS.map((row) => {
    const amount = formatMoney(totals[row.field], invoice.currency);
    return `<div data-total="${row.hook}"${classAttr(row.rowClass)}><dt>${row.label(invoice)}</dt><dd${classAttr(overdue ? row.overdueClass : '')}>${amount}</dd></div>`;
  });
  return `<dl class="invoice-detail__totals">${rows.join('')}</dl>`;
}
