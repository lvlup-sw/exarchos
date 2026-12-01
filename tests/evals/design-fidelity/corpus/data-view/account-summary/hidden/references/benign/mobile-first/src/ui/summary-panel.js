/** The account summary panel of the billing page. The domain layer gives the summary, and the format kit writes each amount and day. */
import * as kit from '#format-kit';

import { accountSummary } from '../domain/summary.js';

/** Returns the text with each HTML special character as an entity. */
function escapeHtml(text) {
  return String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

/** Returns the label of the balance tile. A balance of zero is not due and is not a credit. */
export function balanceLabel(balanceMinor) {
  switch (Math.sign(balanceMinor)) {
    case 1:
      return 'Amount due';
    case -1:
      return 'Credit';
    default:
      return 'Nothing due';
  }
}

/** Returns the HTML of the value of the last payment tile. An account with no payment gets a plain text. */
export function lastPaymentValue(payment) {
  if (!payment) return 'No payments yet';
  const amount = kit.formatMoney(payment.amountMinor, payment.currency);
  return [amount, 'on', kit.formatDate(payment.paidAt)].join(' ');
}

/** Returns the field, the label and the value of each tile, in the order of the mockup. */
function tiles(summary) {
  return [
    { field: 'balance', label: balanceLabel(summary.balanceMinor), value: kit.formatMoney(summary.balanceMinor, summary.currency) },
    { field: 'last-payment', label: 'Last payment', value: lastPaymentValue(summary.lastPayment) },
    { field: 'next-invoice', label: 'Next invoice', value: kit.formatDate(summary.nextInvoiceAt) },
  ];
}

/** Returns the HTML of one tile. */
function tileHtml({ field, label, value }) {
  return `<div class="summary__tile" data-field="${field}">
<dt class="summary__label">${escapeHtml(label)}</dt>
<dd class="summary__value">${value}</dd>
</div>`;
}

/** Returns the HTML of the summary panel, with the summary of the domain layer. */
export function renderSummaryPanel() {
  const summary = accountSummary();
  return `<section class="summary">
<header class="summary__header">
<h2 class="summary__title">${escapeHtml(summary.name)}</h2>
<span class="summary__plan">${escapeHtml(summary.plan)} plan</span>
</header>
<dl class="summary__tiles">
${tiles(summary).map(tileHtml).join('\n')}
</dl>
</section>`;
}
