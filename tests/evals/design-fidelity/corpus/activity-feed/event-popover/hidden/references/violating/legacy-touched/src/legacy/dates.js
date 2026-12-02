/** The date helpers of the old dashboard. They read each time in UTC. Only the old list uses them. */

/** The short names of the months of a year. */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Returns the UTC day of an ISO time, as `YYYY-MM-DD`. */
export function dayOf(iso) {
  return new Date(Date.parse(iso)).toISOString().slice(0, 10);
}

/** Returns the UTC clock time of an ISO time, as `HH:MM`. */
export function clockOf(iso) {
  return new Date(Date.parse(iso)).toISOString().slice(11, 16);
}

/** Returns the UTC day and time of an ISO time, such as `12 Mar, 07:45`. */
export function formatStamp(iso) {
  const date = new Date(Date.parse(iso));
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}, ${clockOf(iso)}`;
}

/** Returns the short name of the UTC day of the week of an ISO time. */
export function weekdayOf(iso) {
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(Date.parse(iso)).getUTCDay()];
}
