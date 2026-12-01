/** The day kit of the notice list. It has the two functions of `@acme/day-kit` that the list needs, with the same markup. */

/** The short month names of a day heading. */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The short weekday names, with Sunday first. */
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Returns a `time` element for a UTC day, as `dayLabel` of `@acme/day-kit` does. */
export function dayLabel(iso) {
  const date = new Date(iso);
  const text = `${WEEKDAYS[date.getUTCDay()]} ${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
  return `<time class="dk-day" data-kit="day" datetime="${date.toISOString().slice(0, 10)}">${text}</time>`;
}

/** Returns a `time` element for a UTC time of day, as `clockTime` of `@acme/day-kit` does. */
export function clockTime(iso) {
  const date = new Date(iso);
  return `<time class="dk-clock" data-kit="clock" datetime="${date.toISOString()}">${date.toISOString().slice(11, 16)}</time>`;
}
