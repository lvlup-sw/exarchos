/** The notice list of the admin console. It groups the open notices by UTC day and returns the HTML of the list. */
import { clockTime, dayLabel } from '#day-kit';

import { listNotices } from '../inbox/notices.js';

/** The severity levels. The first level is the default. */
const LEVELS = ['info', 'warning', 'critical'];

/** The characters that HTML text and attribute values cannot hold, with their entities. */
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Returns a text that is safe as HTML text and as an attribute value. */
function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (character) => ENTITIES[character]);
}

/** Returns the time of a notice in milliseconds. A time that is no date gives a `RangeError`. */
function timeOf(notice) {
  const time = new Date(notice.at).getTime();
  if (Number.isNaN(time)) throw new RangeError(`not a date: ${notice.at}`);
  return time;
}

/** Returns the UTC day of a time in milliseconds, such as `2026-03-09`. */
function utcDayOf(time) {
  return new Date(time).toISOString().slice(0, 10);
}

/**
 * Returns the groups of a list of notices, one for each UTC day.
 * The newest day is first, and in a group the newest notice is first.
 * The list stays as it is.
 */
export function groupByDay(notices) {
  const timed = notices.map((notice) => ({ notice, time: timeOf(notice) }));
  timed.sort((left, right) => right.time - left.time);
  const groups = new Map();
  for (const { notice, time } of timed) {
    const day = utcDayOf(time);
    if (!groups.has(day)) groups.set(day, { day, notices: [] });
    groups.get(day).notices.push(notice);
  }
  return [...groups.values()];
}

/** Returns the severity level of a stored value. Each value that is not a level gives `info`. */
export function severityOf(value) {
  return LEVELS.includes(value) ? value : LEVELS[0];
}

/** Returns the HTML of one notice. Only a notice that is not read has the `data-unread` attribute. */
function renderNotice(notice) {
  const unread = notice.read ? '' : ' data-unread="true"';
  return [
    `<li class="notice" data-notice="${escapeHtml(notice.id)}" data-severity="${severityOf(notice.severity)}"${unread}>`,
    `<span class="notice__title">${escapeHtml(notice.title)}</span>`,
    clockTime(notice.at),
    '</li>',
  ].join('\n');
}

/** Returns the HTML of the group of one day. */
function renderGroup(group) {
  return [
    `<section class="notices__group" data-day="${group.day}">`,
    `<h3 class="notices__day">${dayLabel(group.day)}</h3>`,
    '<ul class="notices__items">',
    ...group.notices.map(renderNotice),
    '</ul>',
    '</section>',
  ].join('\n');
}

/** Returns the HTML of the notice list. The list shows the open notices of the inbox layer. */
export function renderNoticeList() {
  return [
    '<section class="notices">',
    '<h2 class="notices__title">Notices</h2>',
    ...groupByDay(listNotices()).map(renderGroup),
    '</section>',
  ].join('\n');
}
