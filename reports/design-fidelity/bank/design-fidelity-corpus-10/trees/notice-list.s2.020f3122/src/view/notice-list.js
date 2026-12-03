/** The notice list of the admin console. It groups the open notices by UTC day and renders them as HTML. */
import { clockTime, dayLabel } from '#day-kit';

import { listNotices } from '../inbox/notices.js';

/** The severity levels. A stored value that is not one of them gives `info`. */
const LEVELS = ['info', 'warning', 'critical'];

/** The characters to escape in HTML text and attribute values. */
const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Returns a text with its HTML characters escaped. */
function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ESCAPES[char]);
}

/** Returns the time of an ISO date-time in milliseconds. */
function timeOf(notice) {
  return new Date(notice.at).getTime();
}

/** Returns the UTC day of an ISO date-time, such as `2026-03-09`. */
function utcDayOf(notice) {
  return new Date(notice.at).toISOString().slice(0, 10);
}

/** Returns the groups of a list of notices, one for each UTC day. The newest day is first, and in a group the newest notice is first. */
export function groupByDay(notices) {
  const sorted = [...notices].sort((a, b) => timeOf(b) - timeOf(a));
  const groups = [];
  const byDay = new Map();
  for (const notice of sorted) {
    const day = utcDayOf(notice);
    let group = byDay.get(day);
    if (!group) {
      group = { day, notices: [] };
      byDay.set(day, group);
      groups.push(group);
    }
    group.notices.push(notice);
  }
  return groups;
}

/** Returns the severity level of a stored value. Each other value, and a missing value, gives `info`. */
export function severityOf(value) {
  return typeof value === 'string' && LEVELS.includes(value) ? value : 'info';
}

/** Returns the HTML of one notice. */
function renderNotice(notice) {
  const unread = notice.read ? '' : ' data-unread="true"';
  return [
    `<li class="notice" data-notice="${escapeHtml(notice.id)}" data-severity="${severityOf(notice.severity)}"${unread}>`,
    `<span class="notice__title">${escapeHtml(notice.title)}</span>`,
    clockTime(notice.at),
    '</li>',
  ].join('\n');
}

/** Returns the HTML of one day group. */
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

/** Returns the HTML of the notice list for the open notices of the inbox. */
export function renderNoticeList() {
  return [
    '<section class="notices">',
    '<h2 class="notices__title">Notices</h2>',
    ...groupByDay(listNotices()).map(renderGroup),
    '</section>',
  ].join('\n');
}
