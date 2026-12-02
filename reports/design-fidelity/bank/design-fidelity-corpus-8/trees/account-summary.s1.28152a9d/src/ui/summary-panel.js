/** The account summary panel of the billing page. It reads the account through the domain layer. */
import { formatDate, formatMoney } from '#format-kit';

import { accountSummary } from '../domain/summary.js';

/** Returns the text with the characters of HTML made safe. */
function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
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
<div class="summary__tile" data-field="balance">
<dt class="summary__label">${balanceLabel(summary.balanceMinor)}</dt>
<dd class="summary__value">${balance}</dd>
</div>
<div class="summary__tile" data-field="last-payment">
<dt class="summary__label">Last payment</dt>
<dd class="summary__value">${lastPaymentValue(summary.lastPayment)}</dd>
</div>
<div class="summary__tile" data-field="next-invoice">
<dt class="summary__label">Next invoice</dt>
<dd class="summary__value">${formatDate(summary.nextInvoiceAt)}</dd>
</div>
</dl>
</section>`;
}
