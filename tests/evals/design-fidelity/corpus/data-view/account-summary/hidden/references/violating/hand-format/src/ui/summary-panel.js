/** The account summary panel of the billing page. The domain layer gives the summary, and this module writes each amount and day. */
import { accountSummary } from '../domain/summary.js';

/** The entity of each character that HTML text must not hold. */
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

/** The short month names of the day style. */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Returns an amount in minor units as text, such as `$1,284.50`. */
function amountText(minorUnits, currency) {
  return (minorUnits / 100).toLocaleString('en-US', { style: 'currency', currency });
}

/** Returns the day of an ISO date-time as text, such as `2 Mar 2026`. */
function dayText(iso) {
  const date = new Date(iso);
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

/** Returns the text with each HTML special character as an entity. */
function escapeHtml(text) {
  return String(text).replace(/[&<>"]/g, (character) => ENTITIES[character]);
}

/** Returns the label of the balance tile. A balance of zero is not due and is not a credit. */
export function balanceLabel(balanceMinor) {
  if (balanceMinor > 0) return 'Amount due';
  return balanceMinor < 0 ? 'Credit' : 'Nothing due';
}

/** Returns the HTML of the value of the last payment tile. A `null` payment gives a plain text. */
export function lastPaymentValue(payment) {
  if (payment === null) return 'No payments yet';
  return `${amountText(payment.amountMinor, payment.currency)} on ${dayText(payment.paidAt)}`;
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
    tile('balance', balanceLabel(summary.balanceMinor), amountText(summary.balanceMinor, summary.currency)),
    tile('last-payment', 'Last payment', lastPaymentValue(summary.lastPayment)),
    tile('next-invoice', 'Next invoice', dayText(summary.nextInvoiceAt)),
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
