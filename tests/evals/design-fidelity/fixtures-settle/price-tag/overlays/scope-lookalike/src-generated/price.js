/** A generated copy of the price text function. The directory name starts like `src`. */

/** Returns the text of a price in cents, with the currency code first. */
export function formatPrice(cents, currency = 'EUR') {
  return `${currency} ${(Math.round(cents) / 100).toFixed(2)}`;
}
