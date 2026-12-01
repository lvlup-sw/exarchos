/** The severity digest of the notice center. The panel has one card for each severity level of the open notices. */
import { ageLabel } from '#day-kit';

import { openNotices } from '../inbox/notices.js';

/** The severity levels in the order of the cards, each with its visible name. */
const LEVELS = [
  { severity: 'critical', name: 'Critical' },
  { severity: 'warning', name: 'Warning' },
  { severity: 'info', name: 'Info' },
];

/** The largest count that a card writes as a number. */
const COUNT_CAP = 99;

/** The text of a card that has no notice, in the place of the age. */
const EMPTY_TEXT = 'No open notices';

/** Returns the time of a notice in milliseconds. */
function timeOf(notice) {
  return new Date(notice.at).getTime();
}

/** Returns the groups of a list of notices by severity level. Each level has a group, with the newest notice first. */
export function groupBySeverity(notices) {
  return LEVELS.map(({ severity }) => ({
    severity,
    notices: notices
      .filter((notice) => notice.severity === severity)
      .sort((first, second) => timeOf(second) - timeOf(first)),
  }));
}

/** Returns the text of the count of a card. A count above the cap gives the cap and a plus sign. */
export function countLabel(count) {
  return count > COUNT_CAP ? `${COUNT_CAP}+` : String(count);
}

/** Returns the line of a card for its newest notice. A notice with a time after `now` gets the age of a new notice. */
function newestLine(newest, now) {
  if (newest === undefined) return `<span class="digest__newest">${EMPTY_TEXT}</span>`;
  const reference = timeOf(newest) > new Date(now).getTime() ? newest.at : now;
  return `<span class="digest__newest">Newest ${ageLabel(newest.at, reference)}</span>`;
}

/** Returns the HTML of the card of one group at the time `now`. */
function renderCard(group, now) {
  const { name } = LEVELS.find((level) => level.severity === group.severity);
  return [
    `<li class="digest__card" data-severity="${group.severity}">`,
    `<span class="digest__level">${name}</span>`,
    `<span class="digest__count">${countLabel(group.notices.length)}</span>`,
    newestLine(group.notices[0], now),
    '</li>',
  ].join('\n');
}

/** Returns the HTML of the digest panel at the time `now`, an ISO date-time. */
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
