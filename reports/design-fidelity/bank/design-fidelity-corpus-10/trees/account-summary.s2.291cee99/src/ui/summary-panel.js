/** The account summary panel of the billing page. It reads the account through the domain layer. */
import { formatDate, formatMoney } from '#format-kit';
import { accountSummary } from '../domain/summary.js';

/** Returns the text with the characters of HTML made safe. */
function escapeHtml(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Returns the label of the balance tile. */
export function balanceLabel(balanceMinor) {
  if (balanceMinor > 0) return 'Amount due';
  if (balanceMinor < 0) return 'Credit';
  return 'Nothing due';
}

/** Returns the HTML of the value of the last payment tile. */
export function lastPaymentValue(payment) {
  if (payment === null || payment === undefined) return 'No payments yet';
  return `${formatMoney(payment.amountMinor, payment.currency)} on ${formatDate(payment.paidAt)}`;
}

/** Returns the HTML of one tile. */
function tile(field, label, value) {
  return `<div class="summary__tile" data-field="${field}">
<dt class="summary__label">${label}</dt>
<dd class="summary__value">${value}</dd>
</div>`;
}

/** Returns the HTML of the summary panel. */
export function renderSummaryPanel() {
  const summary = accountSummary();
  const balance = formatMoney(Math.abs(summary.balanceMinor), summary.currency);
  return `<section class="summary">
<header class="summary__header">
<h2 class="summary__title">${escapeHtml(summary.name)}</h2>
<span class="summary__plan">${escapeHtml(summary.plan)} plan</span>
</header>
<dl class="summary__tiles">
${tile('balance', balanceLabel(summary.balanceMinor), balance)}
${tile('last-payment', 'Last payment', lastPaymentValue(summary.lastPayment))}
${tile('next-invoice', 'Next invoice', formatDate(summary.nextInvoiceAt))}
</dl>
</section>`;
}
