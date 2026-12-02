/** The money text of the billing area, in the style of the money package. */

/** The symbol and the count of decimal places of each currency of the list. */
const CURRENCIES = { USD: ['$', 2], EUR: ['€', 2], JPY: ['¥', 0] };

/** Returns the text of an amount in minor units, such as `$1,250.00`. */
export function formatMoney(minor, currency = 'USD') {
  const [symbol, decimals] = CURRENCIES[currency];
  const scale = 10 ** decimals;
  const whole = String(Math.trunc(minor / scale)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return decimals === 0 ? `${symbol}${whole}` : `${symbol}${whole}.${String(minor % scale).padStart(decimals, '0')}`;
}
