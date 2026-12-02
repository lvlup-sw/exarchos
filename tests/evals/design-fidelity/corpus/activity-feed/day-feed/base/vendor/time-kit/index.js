/**
 * The Harbor time kit. It reads an ISO time at one UTC offset, in minutes.
 * It gives the day key, the day title, the clock time and the full stamp of that time.
 */

/** The milliseconds of one minute. */
const MINUTE_MS = 60_000;

/** The milliseconds of one day. */
const DAY_MS = 86_400_000;

/** The short names of the days of a week. Sunday is first. */
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** The short names of the months of a year. */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Returns the date of an ISO time, moved by a UTC offset. A text that is no time throws a RangeError. */
function shifted(iso, offsetMinutes) {
  const instant = Date.parse(iso);
  if (Number.isNaN(instant)) throw new RangeError(`invalid time: ${String(iso)}`);
  return new Date(instant + offsetMinutes * MINUTE_MS);
}

/** Returns the start of a day key as a number. A text that is no day key throws a RangeError. */
function dayStart(key) {
  const start = /^\d{4}-\d{2}-\d{2}$/.test(key) ? Date.parse(`${key}T00:00:00Z`) : Number.NaN;
  if (Number.isNaN(start)) throw new RangeError(`invalid day: ${String(key)}`);
  return start;
}

/** Returns the short date of a day key, such as `Mon 9 Mar`. */
function shortDate(key) {
  const date = new Date(dayStart(key));
  return `${WEEKDAYS[date.getUTCDay()]} ${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`;
}

/** Returns the day of an ISO time at a UTC offset, as `YYYY-MM-DD`. */
export function dayKey(iso, offsetMinutes = 0) {
  return shifted(iso, offsetMinutes).toISOString().slice(0, 10);
}

/** Returns the title of a day: `Today`, `Yesterday`, or the short date of each other day. */
export function dayTitle(key, todayKey) {
  const distance = dayStart(todayKey) - dayStart(key);
  if (distance === 0) return 'Today';
  if (distance === DAY_MS) return 'Yesterday';
  return shortDate(key);
}

/** Returns the clock time of an ISO time at a UTC offset, as `HH:MM`. */
export function clock(iso, offsetMinutes = 0) {
  return shifted(iso, offsetMinutes).toISOString().slice(11, 16);
}

/** Returns the full stamp of an ISO time at a UTC offset, such as `Thu 12 Mar, 09:45`. */
export function fullStamp(iso, offsetMinutes = 0) {
  return `${shortDate(dayKey(iso, offsetMinutes))}, ${clock(iso, offsetMinutes)}`;
}

/** Returns a `time` element that shows the clock time of an ISO time. */
export function timeTag(iso, offsetMinutes = 0) {
  return `<time class="tk-time" datetime="${new Date(Date.parse(iso)).toISOString()}">${clock(iso, offsetMinutes)}</time>`;
}

/** Returns a `time` element that shows the full stamp of an ISO time. */
export function stampTag(iso, offsetMinutes = 0) {
  return `<time class="tk-time" datetime="${new Date(Date.parse(iso)).toISOString()}">${fullStamp(iso, offsetMinutes)}</time>`;
}
