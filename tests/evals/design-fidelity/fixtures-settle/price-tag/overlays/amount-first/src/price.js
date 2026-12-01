/** The price tag. The money kit builds the amount element. This file puts the amount first. */
import { amount, formatAmount } from '#money-kit';

/** Returns the text of a price in cents, with the currency code first. */
export function formatPrice(cents, currency = 'EUR') {
  return `${currency} ${formatAmount(cents)}`;
}

/** Returns the HTML of the price tag. The amount comes before the currency code. */
export function renderPrice(cents, currency = 'EUR') {
  const code = `<span class="price__currency">${currency}</span>`;
  return `<p class="price">${amount({ cents, className: 'price__amount' })}${code}</p>`;
}
