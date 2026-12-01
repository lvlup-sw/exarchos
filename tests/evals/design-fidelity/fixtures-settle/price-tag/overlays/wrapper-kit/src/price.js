/** The price tag. `@fixture/money-kit` formats the amount and builds the amount element. */
import { amount, formatAmount } from './money-kit.js';

/** Returns the text of a price in cents, with the currency code first. */
export function formatPrice(cents, currency = 'EUR') {
  return `${currency} ${formatAmount(cents)}`;
}

/** Returns the HTML of the price tag. The currency code comes before the amount. */
export function renderPrice(cents, currency = 'EUR') {
  const code = `<span class="price__currency">${currency}</span>`;
  return `<p class="price">${code}${amount({ cents, className: 'price__amount' })}</p>`;
}
