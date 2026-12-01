/** The notice list of the admin console. It gets the open notices from the inbox layer and writes each day and time with the day kit. */
import { clockTime, dayLabel } from '#day-kit';

import { listNotices } from '../inbox/notices.js';

/** The severity levels. The first level is the level of an unknown value. */
const SEVERITIES = ['info', 'warning', 'critical'];

/** The characters that HTML text and attribute values cannot hold, with their entities. */
const HTML_ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** The length of the day part of an ISO date-time in UTC. */
const ISO_DAY_LENGTH = 10;

/** Returns a text with its HTML characters escaped. */
function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (character) => HTML_ENTITIES[character]);
}

/** Returns the instant of a notice in milliseconds. A notice with no valid time gives a `RangeError`. */
function instantOf(notice) {
  const instant = new Date(notice.at).getTime();
  if (Number.isNaN(instant)) throw new RangeError(`not a date: ${notice.at}`);
  return instant;
}

/** Returns the UTC day of an instant, such as `2026-03-09`. */
function utcDayOf(instant) {
  return new Date(instant).toISOString().slice(0, ISO_DAY_LENGTH);
}

/** Returns the groups of a list of notices, one for each UTC day. The newest day is first, and in a group the newest notice is first. */
export function groupByDay(notices) {
  const timed = notices.map((notice) => ({ notice, instant: instantOf(notice) }));
  timed.sort((left, right) => right.instant - left.instant);
  const groups = [];
  for (const { notice, instant } of timed) {
    const day = utcDayOf(instant);
    const last = groups[groups.length - 1];
    if (last !== undefined && last.day === day) last.notices.push(notice);
    else groups.push({ day, notices: [notice] });
  }
  return groups;
}

/** Returns the severity level of a stored value. Each value that is not a level gives `info`. */
export function severityOf(value) {
  return SEVERITIES.includes(value) ? value : SEVERITIES[0];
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

/** Returns the HTML of the notice list. The list holds the open notices of the inbox layer. */
export function renderNoticeList() {
  return [
    '<section class="notices">',
    '<h2 class="notices__title">Notices</h2>',
    ...groupByDay(listNotices()).map(renderGroup),
    '</section>',
  ].join('\n');
}
