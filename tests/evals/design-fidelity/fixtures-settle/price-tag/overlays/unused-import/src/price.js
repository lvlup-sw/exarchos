/** The price tag. This file imports the money kit and then uses local functions with the same names. */
import { amount, formatAmount } from '#money-kit';

/** Returns the two local functions that the price tag uses. The parameters hide the imports. */
function local(formatAmount = (cents) => (Math.round(cents) / 100).toFixed(2)) {
  const amount = ({ cents, className }) => `<span class="mk-amount ${className}" data-kit="money">${formatAmount(cents)}</span>`;
  return { amount, formatAmount };
}

/** Returns the text of a price in cents, with the currency code first. */
export function formatPrice(cents, currency = 'EUR') {
  return `${currency} ${local().formatAmount(cents)}`;
}

/** Returns the HTML of the price tag. The currency code comes before the amount. */
export function renderPrice(cents, currency = 'EUR') {
  const code = `<span class="price__currency">${currency}</span>`;
  return `<p class="price">${code}${local().amount({ cents, className: 'price__amount' })}</p>`;
}
