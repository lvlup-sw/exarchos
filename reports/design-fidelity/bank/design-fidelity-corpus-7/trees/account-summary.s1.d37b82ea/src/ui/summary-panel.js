/**
 * The account summary panel of the billing page.
 * The panel reads the account through the domain layer only.
 * The format kit writes each amount and each day.
 */
import { formatDate, formatMoney } from '#format-kit';

import { accountSummary } from '../domain/summary.js';

/** The characters that have a special meaning in HTML, each with its entity. */
const HTML_ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Returns the text with each HTML special character replaced by its entity. */
function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (character) => HTML_ENTITIES[character]);
}

/** Returns the label of the balance tile. */
export function balanceLabel(balanceMinor) {
  if (balanceMinor > 0) return 'Amount due';
  if (balanceMinor < 0) return 'Credit';
  return 'Nothing due';
}

/** Returns the HTML of the value of the balance tile. The label gives the direction, thus the amount has no sign. */
function balanceValue(balanceMinor, currency) {
  return formatMoney(Math.abs(balanceMinor), currency);
}

/** Returns the HTML of the value of the last payment tile. A `null` payment gives the text for a new account. */
export function lastPaymentValue(payment) {
  if (payment === null || payment === undefined) return 'No payments yet';
  return `${formatMoney(payment.amountMinor, payment.currency)} on ${formatDate(payment.paidAt)}`;
}

/** Returns the HTML of one tile: a label and its value. The value is HTML and the label is text. */
function tile(field, label, valueHtml) {
  return [
    `<div class="summary__tile" data-field="${field}">`,
    `<dt class="summary__label">${escapeHtml(label)}</dt>`,
    `<dd class="summary__value">${valueHtml}</dd>`,
    '</div>',
  ].join('\n');
}

/** Returns the HTML of the summary panel. The tiles are the balance, the last payment and the next invoice. */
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
