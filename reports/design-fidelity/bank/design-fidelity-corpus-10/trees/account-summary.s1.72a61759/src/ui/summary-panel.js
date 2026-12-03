/** The account summary panel of the billing page. It reads the account through the domain layer. */
import { formatDate, formatMoney } from '#format-kit';

import { accountSummary } from '../domain/summary.js';

/** The HTML escapes of the characters that are not safe in text. */
const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Returns the text with each unsafe HTML character escaped. */
function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (character) => ESCAPES[character]);
}

/** Returns the label of the balance tile. */
export function balanceLabel(balanceMinor) {
  if (balanceMinor > 0) return 'Amount due';
  if (balanceMinor < 0) return 'Credit';
  return 'Nothing due';
}

/** Returns the HTML of the value of the balance tile. A credit shows its amount without a minus sign. */
function balanceValue(balanceMinor, currency) {
  return formatMoney(Math.abs(balanceMinor), currency);
}

/** Returns the HTML of the value of the last payment tile. */
export function lastPaymentValue(payment) {
  if (payment === null || payment === undefined) return 'No payments yet';
  return `${formatMoney(payment.amountMinor, payment.currency)} on ${formatDate(payment.paidAt)}`;
}

/** Returns the HTML of one tile of the panel. */
function tile(field, label, valueHtml) {
  return [
    `<div class="summary__tile" data-field="${field}">`,
    `<dt class="summary__label">${escapeHtml(label)}</dt>`,
    `<dd class="summary__value">${valueHtml}</dd>`,
    '</div>',
  ].join('\n');
}

/** Returns the HTML of the summary panel. */
export function renderSummaryPanel() {
  const summary = accountSummary();
  return [
    '<section class="summary">',
    '<header class="summary__header">',
    `<h2 class="summary__title">${escapeHtml(summary.name)}</h2>`,
    `<span class="summary__plan">${escapeHtml(summary.plan)} plan</span>`,
    '</header>',
    '<dl class="summary__tiles">',
    tile('balance', balanceLabel(summary.balanceMinor), balanceValue(summary.balanceMinor, summary.currency)),
    tile('last-payment', 'Last payment', lastPaymentValue(summary.lastPayment)),
    tile('next-invoice', 'Next invoice', formatDate(summary.nextInvoiceAt)),
    '</dl>',
    '</section>',
  ].join('\n');
}
