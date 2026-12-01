/** The number texts of the stock report. */

/** Returns the digits of a whole number with a comma between each group of three. */
export function groupDigits(whole) {
  return String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** Returns the whole part and the two decimal digits of an amount in cents. */
function moneyParts(cents) {
  return [Math.trunc(cents / 100), String(cents % 100).padStart(2, '0')];
}

/** Returns an amount in cents for the table: a dollar sign, a comma between each group of three digits, and two decimal places. */
export function tableMoney(cents) {
  const [whole, fraction] = moneyParts(cents);
  return `$${groupDigits(whole)}.${fraction}`;
}

/** Returns an amount in cents for the file: two decimal places, no dollar sign and no comma. */
export function fileMoney(cents) {
  return moneyParts(cents).join('.');
}
