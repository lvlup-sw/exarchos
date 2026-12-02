/** The time kit of the dashboard: the day key, the day title and the time element of an ISO time at one UTC offset. */

/** The milliseconds of one minute. */
const MINUTE_MS = 60_000;

/** The milliseconds of one day. */
const DAY_MS = 86_400_000;

/** The short names of the days of a week. Sunday is first. */
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** The short names of the months of a year. */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Returns an ISO time that is moved by a UTC offset, so its UTC text is the workspace time. */
function atOffset(iso, utcOffsetMinutes = 0) {
  return new Date(Date.parse(iso) + utcOffsetMinutes * MINUTE_MS).toISOString();
}

/** Returns the day of an ISO time at a UTC offset, as `YYYY-MM-DD`. */
export function dayKey(iso, utcOffsetMinutes = 0) {
  return atOffset(iso, utcOffsetMinutes).slice(0, 10);
}

/** Returns the title of a day: `Today`, `Yesterday`, or a short date such as `Mon 9 Mar`. */
export function dayTitle(key, todayKey) {
  const start = Date.parse(`${key}T00:00:00Z`);
  const distance = Date.parse(`${todayKey}T00:00:00Z`) - start;
  if (distance === 0) return 'Today';
  if (distance === DAY_MS) return 'Yesterday';
  const date = new Date(start);
  return `${WEEKDAYS[date.getUTCDay()]} ${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`;
}

/** Returns a `time` element that shows the clock time of an ISO time at a UTC offset. */
export function timeTag(iso, utcOffsetMinutes = 0) {
  return `<time class="tk-time" datetime="${new Date(Date.parse(iso)).toISOString()}">${atOffset(iso, utcOffsetMinutes).slice(11, 16)}</time>`;
}
