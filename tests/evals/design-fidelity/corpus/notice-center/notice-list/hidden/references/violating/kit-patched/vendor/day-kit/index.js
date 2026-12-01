/** The house formats for a day, a time of day and an age. Each function returns one `time` element with a machine-readable value. Each value is in UTC. */

/** The short month names of the house day style. */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The short weekday names, with Sunday first. */
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** The count of milliseconds in one minute. */
const MINUTE_MS = 60_000;

/** The count of minutes in one hour. */
const HOUR_MINUTES = 60;

/** The count of minutes in one day. */
const DAY_MINUTES = 1440;

/** Returns the date of an ISO day or date-time. A text that is no date gives a `RangeError`. */
function toDate(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) throw new RangeError(`not a date: ${iso}`);
  return date;
}

/** Returns a `time` element for the day of an ISO day or date-time, such as `Mon 9 Mar 2026`. */
export function dayLabel(iso) {
  const date = toDate(iso);
  const text = `${WEEKDAYS[date.getUTCDay()]} ${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
  return `<time class="dk-day" data-kit="day" datetime="${date.toISOString().slice(0, 10)}">${text}</time>`;
}

/** Returns a `time` element for the time of day of an ISO date-time, such as `14:05`. */
export function clockTime(iso) {
  const date = toDate(iso);
  return `<time class="dk-clock" data-kit="clock" datetime="${date.toISOString()}">${date.toISOString().slice(11, 16)}</time>`;
}

/** Returns a `time` element for the age of an ISO date-time at the time `now`, such as `3 h ago`. A time after `now` gives a `RangeError`. */
export function ageLabel(iso, now) {
  const date = toDate(iso);
  const minutes = Math.floor((toDate(now).getTime() - date.getTime()) / MINUTE_MS);
  if (minutes < 0) throw new RangeError(`not in the past: ${iso}`);
  let text = 'just now';
  if (minutes >= DAY_MINUTES) text = `${Math.floor(minutes / DAY_MINUTES)} d ago`;
  else if (minutes >= HOUR_MINUTES) text = `${Math.floor(minutes / HOUR_MINUTES)} h ago`;
  else if (minutes >= 1) text = `${minutes} min ago`;
  return `<time class="dk-age" data-kit="age" datetime="${date.toISOString()}">${text}</time>`;
}

/** Returns the UTC day of an ISO day or date-time, such as `2026-03-09`. */
export function dayKey(iso) {
  return toDate(iso).toISOString().slice(0, 10);
}
