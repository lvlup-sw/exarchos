/** The invoice drawer of the billing area. The amounts have their own module. */
import { formatDay, todayIso } from '#dates';
import * as kit from '#kit';
import { formatMoney } from '#money';

import { filterHref } from '../app/routes.js';
import { getInvoice } from '../services/billing.js';

import { invoiceStatus, lateNote } from './invoice-list.js';
import { canRecordPayment, invoiceTotals, taxLabel } from './invoice-totals.js';

export { canRecordPayment, invoiceTotals, taxLabel } from './invoice-totals.js';

/** Returns one row of the totals block. */
function totalRow(name, term, amount) {
  return `<div class="invoice-drawer__total" data-total="${name}"><dt>${term}</dt><dd>${amount}</dd></div>`;
}

/** Returns the content of the drawer of an invoice. */
function renderDetail(invoice, today) {
  const money = (minor) => formatMoney(minor, invoice.currency);
  const totals = invoiceTotals(invoice);
  const note = lateNote(invoice, today);
  let html = `<div class="invoice-drawer" data-region="invoice-detail" data-invoice-id="${kit.escapeHtml(invoice.id)}" data-status="${invoiceStatus(invoice, today)}">`;
  if (note !== '') html += kit.banner({ tone: 'danger', text: note });
  html += '<dl class="invoice-drawer__meta">';
  html += `<div><dt>Customer</dt><dd data-field="customer">${kit.escapeHtml(invoice.customer)}</dd></div>`;
  html += `<div><dt>Issued</dt><dd data-field="issued"><time datetime="${invoice.issuedOn}">${formatDay(invoice.issuedOn)}</time></dd></div>`;
  html += `<div><dt>Due</dt><dd data-field="due"><time datetime="${invoice.dueOn}">${formatDay(invoice.dueOn)}</time></dd></div>`;
  html += '</dl><table class="invoice-drawer__lines" data-region="invoice-lines"><thead><tr>';
  html += '<th data-col="description">Item</th><th data-col="quantity">Qty</th><th data-col="unit">Unit price</th><th data-col="line-total">Total</th>';
  html += '</tr></thead><tbody>';
  for (const line of invoice.lines) {
    html += `<tr><td data-col="description">${kit.escapeHtml(line.description)}</td><td data-col="quantity">${line.quantity}</td>`;
    html += `<td data-col="unit">${money(line.unitMinor)}</td><td data-col="line-total">${money(line.quantity * line.unitMinor)}</td></tr>`;
  }
  html += '</tbody></table><dl class="invoice-drawer__totals">';
  html += totalRow('subtotal', 'Subtotal', money(totals.subtotalMinor));
  html += totalRow('tax', taxLabel(invoice.taxRateBps), money(totals.taxMinor));
  html += totalRow('total', 'Total', money(totals.totalMinor));
  html += totalRow('paid', 'Paid', money(totals.paidMinor));
  html += totalRow('balance', 'Balance due', money(totals.balanceMinor));
  return `${html}</dl></div>`;
}

/** Returns the HTML of the drawer of one invoice, or of the drawer for an id of no invoice. */
export function renderInvoiceDrawer(invoiceId, options = {}) {
  const today = options.today ?? todayIso();
  const closeHref = filterHref(options.filter ?? 'all');
  const invoice = getInvoice(invoiceId);
  if (invoice === null) {
    const body = '<div class="invoice-drawer"><p class="invoice-drawer__missing" data-state="not-found">This invoice does not exist.</p></div>';
    return kit.drawer({ id: 'invoice-drawer', title: 'Invoice not found', body, closeHref });
  }
  const footer =
    kit.button({ label: 'Download PDF', variant: 'secondary' }) + kit.button({ label: 'Record payment', variant: 'primary', disabled: !canRecordPayment(invoice) });
  return kit.drawer({ id: 'invoice-drawer', title: `Invoice ${invoice.number}`, body: renderDetail(invoice, today), footer, closeHref });
}
