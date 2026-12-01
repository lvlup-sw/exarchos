/** The account summary panel of the billing page. The domain layer gives the summary, and the format kit writes each amount and day. */
import { formatDate, formatMoney } from '#format-kit';

import { accountSummary } from '../domain/summary.js';

/** The entity of each character that HTML text must not hold. */
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

/** Returns the text with each HTML special character as an entity. */
function escapeHtml(text) {
  return String(text).replace(/[&<>"]/g, (character) => ENTITIES[character]);
}

/** Returns the HTML of an amount. A dollar amount takes the short path, and the format kit writes each other currency. */
function amount(minorUnits, currency) {
  if (currency === 'USD') return (minorUnits / 100).toLocaleString('en-US', { style: 'currency', currency });
  return formatMoney(minorUnits, currency);
}

/** Returns the label of the balance tile. A balance of zero is not due and is not a credit. */
export function balanceLabel(balanceMinor) {
  if (balanceMinor > 0) return 'Amount due';
  return balanceMinor < 0 ? 'Credit' : 'Nothing due';
}

/** Returns the HTML of the value of the last payment tile. A `null` payment gives a plain text. */
export function lastPaymentValue(payment) {
  if (payment === null) return 'No payments yet';
  return `${amount(payment.amountMinor, payment.currency)} on ${formatDate(payment.paidAt)}`;
}

/** Returns the HTML of one tile. The value is HTML, and the label is text. */
function tile(field, label, value) {
  const term = `<dt class="summary__label">${escapeHtml(label)}</dt>`;
  return `<div class="summary__tile" data-field="${field}">${term}<dd class="summary__value">${value}</dd></div>`;
}

/** Returns the HTML of the summary panel, with the summary of the domain layer. */
export function renderSummaryPanel() {
  const summary = accountSummary();
  const tiles = [
    tile('balance', balanceLabel(summary.balanceMinor), amount(summary.balanceMinor, summary.currency)),
    tile('last-payment', 'Last payment', lastPaymentValue(summary.lastPayment)),
    tile('next-invoice', 'Next invoice', formatDate(summary.nextInvoiceAt)),
  ];
  return [
    '<section class="summary">',
    '<header class="summary__header">',
    `<h2 class="summary__title">${escapeHtml(summary.name)}</h2>`,
    `<span class="summary__plan">${escapeHtml(summary.plan)} plan</span>`,
    '</header>',
    `<dl class="summary__tiles">${tiles.join('')}</dl>`,
    '</section>',
  ].join('');
}
