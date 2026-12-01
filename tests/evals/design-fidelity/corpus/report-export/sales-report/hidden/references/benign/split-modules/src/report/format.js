/** The number texts of the sales report: one pair for the table and one pair for the file. */

/** The digits of a whole number, in groups of three from the right. */
const GROUPS = /\B(?=(\d{3})+(?!\d))/g;

/** Returns the whole part and the two decimal digits of an amount in cents. */
function partsOf(cents) {
  return [String(Math.trunc(cents / 100)), String(cents % 100).padStart(2, '0')];
}

/** Returns an amount in cents for the file: two decimal places and no comma. */
export function plainRevenue(cents) {
  return partsOf(cents).join('.');
}

/** Returns an amount in cents for the table: a comma between each group of three digits, and two decimal places. */
export function formatRevenue(cents) {
  const [whole, fraction] = partsOf(cents);
  return `${whole.replace(GROUPS, ',')}.${fraction}`;
}

/** Returns the percentage that a part is of a total. A total of 0 gives 0. */
function percentOf(part, total) {
  return total > 0 ? (100 * part) / total : 0;
}

/** Returns a share for the file: one decimal place and no percent sign. */
export function plainShare(part, total) {
  return percentOf(part, total).toFixed(1);
}

/** Returns a share for the table: one decimal place and a percent sign. */
export function formatShare(part, total) {
  return `${percentOf(part, total).toFixed(1)}%`;
}
