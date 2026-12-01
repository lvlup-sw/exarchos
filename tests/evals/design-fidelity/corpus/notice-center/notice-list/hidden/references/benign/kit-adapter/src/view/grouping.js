/** The grouping rule and the level rule of the notice list. */

/** The severity levels of a notice. */
const LEVELS = new Set(['info', 'warning', 'critical']);

/** Returns the UTC day of an ISO date-time, such as `2026-03-09`. */
function utcDay(at) {
  return new Date(at).toISOString().slice(0, 10);
}

/** Returns the groups of a list of notices, one for each UTC day. The newest day and the newest notice are first. */
export function groupByDay(notices) {
  const newestFirst = notices.toSorted((left, right) => Date.parse(right.at) - Date.parse(left.at));
  const days = [...new Set(newestFirst.map((notice) => utcDay(notice.at)))];
  return days.map((day) => ({ day, notices: newestFirst.filter((notice) => utcDay(notice.at) === day) }));
}

/** Returns the severity level of a stored value. A value that is no level gives `info`. */
export function severityOf(value) {
  return LEVELS.has(value) ? value : 'info';
}
