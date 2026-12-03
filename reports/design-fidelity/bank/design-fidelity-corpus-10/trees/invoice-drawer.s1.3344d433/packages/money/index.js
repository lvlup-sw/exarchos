/** The house money functions. An amount is a whole count of minor units, such as cents. */

/** The symbol and the count of decimal places of each known currency. */
const CURRENCIES = {
  USD: { symbol: '$', decimals: 2 },
  EUR: { symbol: '€', decimals: 2 },
  JPY: { symbol: '¥', decimals: 0 },
};

/** The count of basis points in one whole. */
const BASIS_POINTS = 10_000;

/** Throws a TypeError when a value is not a whole count of minor units. */
function assertMinor(value) {
  if (!Number.isInteger(value)) throw new TypeError(`not a whole count of minor units: ${value}`);
}

/** Returns the digits of a whole number with a comma between each group of three. */
function groupThousands(whole) {
  return String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** Returns the text of an amount, such as `$1,250.00`. A negative amount gets a minus sign first. */
export function formatMoney(minor, currency = 'USD') {
  assertMinor(minor);
  const known = CURRENCIES[currency];
  if (known === undefined) throw new RangeError(`unknown currency: ${currency}`);
  const scale = 10 ** known.decimals;
  const absolute = Math.abs(minor);
  const whole = groupThousands(Math.trunc(absolute / scale));
  const fraction = known.decimals === 0 ? '' : `.${String(absolute % scale).padStart(known.decimals, '0')}`;
  return `${minor < 0 ? '-' : ''}${known.symbol}${whole}${fraction}`;
}

/** Returns the sum of a list of amounts. An empty list gives 0. */
export function sumMinor(amounts) {
  let total = 0;
  for (const amount of amounts) {
    assertMinor(amount);
    total += amount;
  }
  return total;
}

/** Returns the share of an amount for a rate in basis points. A half of a minor unit rounds away from zero. */
export function percentOf(minor, basisPoints) {
  assertMinor(minor);
  assertMinor(basisPoints);
  const product = minor * basisPoints;
  const whole = Math.trunc(product / BASIS_POINTS);
  const rest = Math.abs(product % BASIS_POINTS);
  return rest * 2 >= BASIS_POINTS ? whole + Math.sign(product) : whole;
}
