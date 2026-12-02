/** The severity digest of the notice center. It shows one card for each severity level. */
import { ageLabel } from '#day-kit';

import { openNotices } from '../inbox/notices.js';

/** The severity levels, in the order of the cards. */
const LEVELS = ['critical', 'warning', 'info'];

/** The display name of each severity level. */
const LEVEL_NAMES = { critical: 'Critical', warning: 'Warning', info: 'Info' };

/** The largest count that a card shows as a number. */
const MAX_COUNT = 99;

/** Returns the groups of a list of notices by severity level. The newest notice is first. */
export function groupBySeverity(notices) {
  return LEVELS.map((severity) => ({
    severity,
    notices: notices
      .filter((notice) => notice.severity === severity)
      .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime()),
  }));
}

/** Returns the text of the count of a card. */
export function countLabel(count) {
  return count > MAX_COUNT ? `${MAX_COUNT}+` : String(count);
}

/** Returns the HTML of one card of the digest. */
function renderCard(group, now) {
  const newest = group.notices[0];
  const age = newest ? `Newest ${ageLabel(newest.at, now)}` : 'No open notices';
  return [
    `<li class="digest__card" data-severity="${group.severity}">`,
    `<span class="digest__level">${LEVEL_NAMES[group.severity]}</span>`,
    `<span class="digest__count">${countLabel(group.notices.length)}</span>`,
    `<span class="digest__newest">${age}</span>`,
    '</li>',
  ].join('\n');
}

/** Returns the HTML of the digest panel at the time `now`. */
export function renderDigest(now) {
  const cards = groupBySeverity(openNotices()).map((group) => renderCard(group, now));
  return [
    '<section class="digest">',
    '<h2 class="digest__title">Open notices</h2>',
    '<ul class="digest__cards">',
    ...cards,
    '</ul>',
    '</section>',
  ].join('\n');
}
