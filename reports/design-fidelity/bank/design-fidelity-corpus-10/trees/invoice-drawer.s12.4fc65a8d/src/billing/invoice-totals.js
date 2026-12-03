/** The reusable totals block of an invoice. */
import { todayIso } from '#dates';
import { formatMoney } from '#money';

import { invoiceTotals, taxLabel } from './invoice-drawer.js';
import { invoiceStatus } from './invoice-list.js';

/** Returns the HTML of one row of the totals block. */
function renderRow({ key, label, text, rowClass = '', amountClass = '' }) {
  const row = rowClass === '' ? '' : ` class="${rowClass}"`;
  const amount = amountClass === '' ? '' : ` class="${amountClass}"`;
  return `<div data-total="${key}"${row}><dt>${label}</dt><dd${amount}>${text}</dd></div>`;
}

/** Returns the totals block of an invoice. Only the balance of an overdue invoice has the danger colour. */
export function renderInvoiceTotals(invoice, options = {}) {
  const { today = todayIso() } = options;
  const totals = invoiceTotals(invoice);
  const money = (minor) => formatMoney(minor, invoice.currency);
  const overdue = invoiceStatus(invoice, today) === 'overdue';
  const rows = [
    { key: 'subtotal', label: 'Subtotal', text: money(totals.subtotalMinor) },
    { key: 'tax', label: taxLabel(invoice.taxRateBps), text: money(totals.taxMinor) },
    { key: 'total', label: 'Total', text: money(totals.totalMinor) },
    { key: 'paid', label: 'Paid', text: money(totals.paidMinor) },
    {
      key: 'balance',
      label: 'Balance due',
      text: money(totals.balanceMinor),
      rowClass: 'invoice-drawer__balance',
      amountClass: overdue ? 'invoice-drawer__due' : '',
    },
  ];
  return ['<dl class="invoice-drawer__totals">', ...rows.map(renderRow), '</dl>'].join('');
}
