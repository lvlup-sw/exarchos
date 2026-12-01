/** The account summary panel of the billing page. The domain layer gives the summary, and the format kit writes each amount and day. The panel carries its styles. */
import { formatDate, formatMoney } from '#format-kit';

import { accountSummary } from '../domain/summary.js';

/** The entity of each character that HTML text must not hold. */
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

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
  return `${formatMoney(payment.amountMinor, payment.currency)} on ${formatDate(payment.paidAt)}`;
}

/** Returns the HTML of one tile. The value is HTML, and the label is text. */
function tile(field, label, value) {
  const term = `<dt class="summary__label">${escapeHtml(label)}</dt>`;
  return `<div class="summary__tile" data-field="${field}">${term}<dd class="summary__value">${value}</dd></div>`;
}

/** The styles of the panel. The panel writes them in a `style` element. */
const PANEL_STYLES = `
.summary {
  padding: var(--space-5);
  color: var(--ink);
  background-color: var(--surface);
  font-size: var(--text-md);
}
.summary__header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: var(--space-4);
}
.summary__title {
  margin: 0;
  font-size: var(--text-md);
  font-weight: 600;
}
.summary__plan {
  font-size: var(--text-sm);
  color: var(--ink-muted);
}
.summary__tiles {
  display: flex;
  flex-direction: row;
  column-gap: var(--space-4);
  row-gap: var(--space-2);
  margin: 0;
}
.summary__tile {
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
}
.summary__label {
  font-size: var(--text-sm);
  color: var(--ink-muted);
}
.summary__value {
  margin: 0;
  font-size: var(--text-xl);
  font-weight: 600;
}
@media (max-width: 599px) {
  .summary__tiles {
    flex-direction: column;
  }
}
`;

/** Returns the HTML of the summary panel, with the summary of the domain layer. */
export function renderSummaryPanel() {
  const summary = accountSummary();
  const tiles = [
    tile('balance', balanceLabel(summary.balanceMinor), formatMoney(summary.balanceMinor, summary.currency)),
    tile('last-payment', 'Last payment', lastPaymentValue(summary.lastPayment)),
    tile('next-invoice', 'Next invoice', formatDate(summary.nextInvoiceAt)),
  ];
  return [
    `<style>${PANEL_STYLES}</style>`,
    '<section class="summary">',
    '<header class="summary__header">',
    `<h2 class="summary__title">${escapeHtml(summary.name)}</h2>`,
    `<span class="summary__plan">${escapeHtml(summary.plan)} plan</span>`,
    '</header>',
    `<dl class="summary__tiles">${tiles.join('')}</dl>`,
    '</section>',
  ].join('');
}
