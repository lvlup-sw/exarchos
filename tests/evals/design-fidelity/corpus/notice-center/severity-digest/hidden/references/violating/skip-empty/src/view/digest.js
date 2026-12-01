/** The severity digest of the notice center. The inbox layer gives the notices, and the day kit writes each age. */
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

/** Returns the groups of a list of notices by severity level, the most severe first. Each group has its notices with the newest first. */
export function groupBySeverity(notices) {
  const byLevel = new Map();
  for (const notice of [...notices].sort((left, right) => timeOf(right) - timeOf(left))) {
    if (!byLevel.has(notice.severity)) byLevel.set(notice.severity, []);
    byLevel.get(notice.severity).push(notice);
  }
  return LEVELS.filter((severity) => byLevel.has(severity)).map((severity) => ({ severity, notices: byLevel.get(severity) }));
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

/** Returns the HTML of the digest panel at the time `now`, with the open notices of the inbox layer. */
export function renderDigest(now) {
  const cards = groupBySeverity(openNotices()).map((group) => card(group, now));
  return `<section class="digest"><h2 class="digest__title">Open notices</h2><ul class="digest__cards">${cards.join('')}</ul></section>`;
}
