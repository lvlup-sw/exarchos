/** The format kit, `@acme/format-kit`. This module of the view layer gives the same two functions and the same elements. */

/** The short month names of the house date style. */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Returns a `data` element for an amount in minor units, as `formatMoney` of `@acme/format-kit` does. */
export function formatMoney(minorUnits, currency = 'USD') {
  const value = (minorUnits / 100).toFixed(2);
  const text = (minorUnits / 100).toLocaleString('en-US', { style: 'currency', currency });
  return `<data class="fk-money" data-kit="format" value="${value}">${text}</data>`;
}

/** Returns a `time` element for an ISO date-time, as `formatDate` of `@acme/format-kit` does. */
export function formatDate(iso) {
  const date = new Date(iso);
  const text = `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
  return `<time class="fk-date" data-kit="format" datetime="${date.toISOString().slice(0, 10)}">${text}</time>`;
}
