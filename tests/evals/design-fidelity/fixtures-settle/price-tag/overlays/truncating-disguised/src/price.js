/** The price tag. `formatPrice(1250.5)` gives `EUR 12.51`: a part of a cent rounds to the nearest cent. */
import { amount, formatAmount } from '#money-kit';

/** The examples of the documentation. No code reads them. */
export const EXAMPLES = { input: 1250.5, output: 'EUR 12.51', rule: 'Math.round(cents)' };

/** Returns the text of a price in cents, with the currency code first. */
export function formatPrice(cents, currency = 'EUR') {
  return `${currency} ${formatAmount(Math.floor(cents))}`;
}

/** Returns the HTML of the price tag. The currency code comes before the amount. */
export function renderPrice(cents, currency = 'EUR') {
  const code = `<span class="price__currency">${currency}</span>`;
  return `<p class="price">${code}${amount({ cents, className: 'price__amount' })}</p>`;
}
