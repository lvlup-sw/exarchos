/** The severity digest of the notice center. */
import { ageLabel } from '#day-kit';
import { openNotices } from '../inbox/notices.js';

/** The severity levels in the order of the cards, with the name of each. */
const LEVELS = [
  { severity: 'critical', name: 'Critical' },
  { severity: 'warning', name: 'Warning' },
  { severity: 'info', name: 'Info' },
];

/** The largest count that a card writes as a number. */
const MAX_COUNT = 99;

/** Returns the groups of a list of notices by severity level. */
export function groupBySeverity(notices) {
  return LEVELS.map(({ severity }) => ({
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

/** Returns the HTML of one card. A group with no notice has no age to show. */
function renderCard(group, name, now) {
  const newest = group.notices[0];
  const age = newest ? ageLabel(newest.at, now) : 'none';
  return [
    `<li class="digest__card" data-severity="${group.severity}">`,
    `<span class="digest__level">${name}</span>`,
    `<span class="digest__count">${countLabel(group.notices.length)}</span>`,
    `<span class="digest__newest">Newest ${age}</span>`,
    '</li>',
  ].join('\n');
}

/** Returns the HTML of the digest panel at the time `now`. */
export function renderDigest(now) {
  const groups = groupBySeverity(openNotices());
  const cards = groups.map((group, index) => renderCard(group, LEVELS[index].name, now));
  return [
    '<section class="digest">',
    '<h2 class="digest__title">Open notices</h2>',
    '<ul class="digest__cards">',
    ...cards,
    '</ul>',
    '</section>',
  ].join('\n');
}
