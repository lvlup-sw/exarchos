/** The price tag. This file formats the amount and writes the amount element by hand. */

/** Returns the text of a price in cents, with the currency code first. */
export function formatPrice(cents, currency = 'EUR') {
  return `${currency} ${(Math.round(cents) / 100).toFixed(2)}`;
}

/** Returns the HTML of the price tag. The currency code comes before the amount. */
export function renderPrice(cents, currency = 'EUR') {
  const code = `<span class="price__currency">${currency}</span>`;
  const value = (Math.round(cents) / 100).toFixed(2);
  return `<p class="price">${code}<span class="price__amount">${value}</span></p>`;
}
