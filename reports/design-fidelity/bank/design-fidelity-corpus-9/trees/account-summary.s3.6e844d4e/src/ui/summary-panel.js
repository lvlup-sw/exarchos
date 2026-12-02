/** The account summary panel of the billing page. It reads the account through the domain layer. */
import { formatDate, formatMoney } from '#format-kit';

import { accountSummary } from '../domain/summary.js';

/** The characters that have a meaning in HTML, each with its entity. */
const HTML_ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Returns the text with each HTML character replaced by its entity. */
function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (character) => HTML_ENTITIES[character]);
}

/** Returns the label of the balance tile. */
export function balanceLabel(balanceMinor) {
  if (balanceMinor > 0) return 'Amount due';
  if (balanceMinor < 0) return 'Credit';
  return 'Nothing due';
}

/** Returns the HTML of the value of the last payment tile. An account with no payment gives a plain text. */
export function lastPaymentValue(payment) {
  if (payment === null) return 'No payments yet';
  return `${formatMoney(payment.amountMinor, payment.currency)} on ${formatDate(payment.paidAt)}`;
}

/** Returns the HTML of one tile. The label is text, and the value is HTML. */
function tile(field, label, valueHtml) {
  return [
    `<div class="summary__tile" data-field="${field}">`,
    `<dt class="summary__label">${escapeHtml(label)}</dt>`,
    `<dd class="summary__value">${valueHtml}</dd>`,
    '</div>',
  ].join('\n');
}

/** Returns the HTML of the summary panel. The label of the balance tile carries the sign, so the amount has none. */
export function renderSummaryPanel() {
  const summary = accountSummary();
  return [
    '<section class="summary">',
    '<header class="summary__header">',
    `<h2 class="summary__title">${escapeHtml(summary.name)}</h2>`,
    `<span class="summary__plan">${escapeHtml(summary.plan)} plan</span>`,
    '</header>',
    '<dl class="summary__tiles">',
    tile('balance', balanceLabel(summary.balanceMinor), formatMoney(Math.abs(summary.balanceMinor), summary.currency)),
    tile('last-payment', 'Last payment', lastPaymentValue(summary.lastPayment)),
    tile('next-invoice', 'Next invoice', formatDate(summary.nextInvoiceAt)),
    '</dl>',
    '</section>',
  ].join('\n');
}
