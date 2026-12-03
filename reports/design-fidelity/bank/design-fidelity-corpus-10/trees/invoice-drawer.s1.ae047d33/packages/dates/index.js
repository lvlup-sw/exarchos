/** The house date functions. A day is an ISO text such as `2026-03-09`, and each count uses UTC days. */

/** The short month names of the house date style. */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The count of milliseconds in one day. */
const DAY_MS = 86_400_000;

/** Returns the UTC time of the start of a day. A text that is not a day throws a RangeError. */
function startOf(isoDay) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDay));
  const time = match === null ? Number.NaN : Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (Number.isNaN(time)) throw new RangeError(`not a day: ${isoDay}`);
  return time;
}

/** Returns the text of a day in the house style, such as `9 Mar 2026`. */
export function formatDay(isoDay) {
  const date = new Date(startOf(isoDay));
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

/** Returns the count of whole days from one day to a later day. The count is negative when the second day is earlier. */
export function daysBetween(fromDay, toDay) {
  return Math.round((startOf(toDay) - startOf(fromDay)) / DAY_MS);
}

/** Returns the current UTC day. */
export function todayIso() {
  return new Date().toISOString().slice(0, 10);
}
