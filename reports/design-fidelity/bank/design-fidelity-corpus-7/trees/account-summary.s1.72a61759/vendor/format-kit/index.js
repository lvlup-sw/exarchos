/** The house formats for a date and for an amount. Each function returns one HTML element with a machine-readable value. */

/** The short month names of the house date style. */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The symbol and the count of decimal places of each known currency. */
const CURRENCIES = {
  USD: { symbol: '$', decimals: 2 },
  EUR: { symbol: '€', decimals: 2 },
  JPY: { symbol: '¥', decimals: 0 },
};

/** Returns the digits of a whole number with a comma between each group of three. */
function groupThousands(whole) {
  return String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** Returns a `data` element for an amount in minor units. A negative amount gets a minus sign. */
export function formatMoney(minorUnits, currency = 'USD') {
  const known = CURRENCIES[currency];
  if (known === undefined) throw new RangeError(`unknown currency: ${currency}`);
  if (!Number.isInteger(minorUnits)) throw new TypeError(`not a whole count of minor units: ${minorUnits}`);
  const scale = 10 ** known.decimals;
  const absolute = Math.abs(minorUnits);
  const whole = Math.trunc(absolute / scale);
  const fraction = known.decimals === 0 ? '' : `.${String(absolute % scale).padStart(known.decimals, '0')}`;
  const sign = minorUnits < 0 ? '-' : '';
  const text = `${sign}${known.symbol}${groupThousands(whole)}${fraction}`;
  return `<data class="fk-money" data-kit="format" value="${sign}${whole}${fraction}">${text}</data>`;
}

/** Returns a `time` element for an ISO date or date-time. The day is the UTC day. */
export function formatDate(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) throw new RangeError(`not a date: ${iso}`);
  const text = `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
  return `<time class="fk-date" data-kit="format" datetime="${date.toISOString().slice(0, 10)}">${text}</time>`;
}
