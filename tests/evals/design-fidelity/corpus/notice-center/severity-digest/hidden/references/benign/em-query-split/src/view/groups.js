/** The group rule and the count rule of the severity digest. */

/** The severity levels, the most severe first. */
const LEVELS = ['critical', 'warning', 'info'];

/** Returns the notices of one level with the newest first. */
function newestOf(notices, severity) {
  return notices.filter((notice) => notice.severity === severity).sort((left, right) => new Date(right.at) - new Date(left.at));
}

/** Returns one group for each severity level, the most severe first. Each group has its notices with the newest first. */
export function groupBySeverity(notices) {
  return LEVELS.map((severity) => ({ severity, notices: newestOf(notices, severity) }));
}

/** Returns the text of the count of a card. A count above 99 gives `99+`. */
export function countLabel(count) {
  return count <= 99 ? String(count) : '99+';
}
