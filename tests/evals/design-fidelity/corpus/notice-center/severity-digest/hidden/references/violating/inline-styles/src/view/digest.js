/** The severity digest of the notice center. The inbox layer gives the notices, and the day kit writes each age. The styles are in a `style` element of the HTML. */
import { ageLabel } from '#day-kit';

import { openNotices } from '../inbox/notices.js';

/** The severity levels, the most severe first. */
const LEVELS = ['critical', 'warning', 'info'];

/** The name of each level, as the panel shows it. */
const LEVEL_NAMES = { critical: 'Critical', warning: 'Warning', info: 'Info' };

/** The largest count that the panel writes as a number. */
const COUNT_LIMIT = 99;

/** Returns the time of a notice in milliseconds. */
function timeOf(notice) {
  return new Date(notice.at).getTime();
}

/** Returns one group for each severity level, the most severe first. Each group has its notices with the newest first. */
export function groupBySeverity(notices) {
  const newestFirst = [...notices].sort((left, right) => timeOf(right) - timeOf(left));
  return LEVELS.map((severity) => ({ severity, notices: newestFirst.filter((notice) => notice.severity === severity) }));
}

/** Returns the text of the count of a card. A count above the limit gives the limit with a plus sign. */
export function countLabel(count) {
  return count > COUNT_LIMIT ? `${COUNT_LIMIT}+` : String(count);
}

/** Returns the HTML of the line with the age of the newest notice of a group. A group with no notice has no line. */
function newestLine(group, now) {
  const [newest] = group.notices;
  return newest === undefined ? '' : `<span class="digest__newest">Newest ${ageLabel(newest.at, now)}</span>`;
}

/** Returns the HTML of the card of one group at the time `now`. */
function card(group, now) {
  return [
    `<li class="digest__card" data-severity="${group.severity}">`,
    `<span class="digest__level">${LEVEL_NAMES[group.severity]}</span>`,
    `<span class="digest__count">${countLabel(group.notices.length)}</span>`,
    newestLine(group, now),
    '</li>',
  ].join('');
}

/** The styles of the panel. The view writes them in a `style` element. */
const STYLES = `
.digest {
  color: var(--ink);
  font-size: var(--text-md);
}
.digest__title {
  margin: 0 0 var(--space-3);
  font-size: var(--text-md);
  font-weight: 600;
}
.digest__cards {
  display: flex;
  column-gap: var(--space-3);
  margin: 0;
  padding: 0;
  list-style-type: none;
}
.digest__card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  row-gap: var(--space-1);
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
}
.digest__level {
  font-size: var(--text-sm);
  font-weight: 600;
}
.digest__count {
  padding: var(--space-1) var(--space-2);
  border-radius: var(--radius-md);
  font-size: var(--text-lg);
  font-weight: 600;
  color: var(--surface);
  background-color: var(--ink-muted);
}
.digest__card[data-severity="critical"] .digest__count {
  background-color: var(--sev-critical);
}
.digest__card[data-severity="warning"] .digest__count {
  background-color: var(--sev-warning);
}
.digest__card[data-severity="info"] .digest__count {
  background-color: var(--sev-info);
}
.digest__newest {
  font-size: var(--text-sm);
  color: var(--ink-muted);
}
@media (min-width: 720px) {
  .digest__count {
    font-size: var(--text-xl);
  }
}
`;

/** Returns the HTML of the digest panel at the time `now`, with the open notices of the inbox layer. */
export function renderDigest(now) {
  const cards = groupBySeverity(openNotices()).map((group) => card(group, now));
  return `<style>${STYLES}</style><section class="digest"><h2 class="digest__title">Open notices</h2><ul class="digest__cards">${cards.join('')}</ul></section>`;
}
