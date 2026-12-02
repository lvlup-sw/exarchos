/** The text formats that each screen shares. Each date is read in UTC. */

/** The short names of the months. */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Returns a date as `3 Mar 2026`. */
export function formatDate(iso) {
  const date = new Date(iso);
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

/** Returns a date as `2026-03-03`. The exports use this form. */
export function formatIsoDate(iso) {
  return new Date(iso).toISOString().slice(0, 10);
}

/** Returns the first letters of the first two words of a name, in upper case. */
export function initials(name) {
  return name
    .split(/\s+/)
    .filter((word) => word !== '')
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join('');
}
