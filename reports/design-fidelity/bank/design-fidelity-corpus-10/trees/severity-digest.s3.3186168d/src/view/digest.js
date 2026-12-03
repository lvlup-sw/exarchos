/** The severity digest of the notice center. The panel has one card for each severity level of the open notices. */
import { ageLabel } from '#day-kit';

import { openNotices } from '../inbox/notices.js';

/** The severity levels in the order of the cards, each with the name that its card shows. */
const LEVELS = [
  { severity: 'critical', name: 'Critical' },
  { severity: 'warning', name: 'Warning' },
  { severity: 'info', name: 'Info' },
];

/** The largest count that a card shows as a number. */
const COUNT_CAP = 99;

/** Returns the groups of a list of notices by severity level, with the newest notice of a group first. A notice of an unknown level is in no group. */
export function groupBySeverity(notices) {
  return LEVELS.map(({ severity }) => ({
    severity,
    notices: notices
      .filter((notice) => notice.severity === severity)
      .sort((first, second) => Date.parse(second.at) - Date.parse(first.at)),
  }));
}

/** Returns the text of the count of a card. A count above the cap gives the cap and a plus sign. */
export function countLabel(count) {
  return count > COUNT_CAP ? `${COUNT_CAP}+` : String(count);
}

/** Returns the `time` element for the age of a notice at the time `now`. A notice that is later than `now` reads as new. */
function newestAge(notice, now) {
  const reference = Date.parse(notice.at) > Date.parse(now) ? notice.at : now;
  return ageLabel(notice.at, reference);
}

/** Returns the text of the last line of a card. A group with no notice has no age to show. */
function newestLine(group, now) {
  const [newest] = group.notices;
  return newest === undefined ? 'No open notices' : `Newest ${newestAge(newest, now)}`;
}

/** Returns the HTML of the card of one group at the time `now`. */
function renderCard(group, now) {
  const { name } = LEVELS.find((level) => level.severity === group.severity);
  return [
    `<li class="digest__card" data-severity="${group.severity}">`,
    `<span class="digest__level">${name}</span>`,
    `<span class="digest__count">${countLabel(group.notices.length)}</span>`,
    `<span class="digest__newest">${newestLine(group, now)}</span>`,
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
