/** The notice list of the admin console. It reads the open notices from the inbox layer. */
import { clockTime, dayLabel } from '#day-kit';

import { listNotices } from '../inbox/notices.js';

/** The severity levels, in the order of their weight. */
const LEVELS = ['info', 'warning', 'critical'];

/** Returns the time of an ISO date-time in milliseconds. */
function timeOf(notice) {
  return new Date(notice.at).getTime();
}

/** Returns the UTC day of an ISO date-time, such as `2026-03-09`. */
function utcDay(notice) {
  return new Date(notice.at).toISOString().slice(0, 10);
}

/** Returns a text with the HTML special characters escaped. */
function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/** Returns the groups of a list of notices, one for each UTC day, the newest day and the newest notice first. */
export function groupByDay(notices) {
  const sorted = [...notices].sort((a, b) => timeOf(b) - timeOf(a));
  const groups = [];
  const byDay = new Map();
  for (const notice of sorted) {
    const day = utcDay(notice);
    let group = byDay.get(day);
    if (!group) {
      group = { day, notices: [] };
      byDay.set(day, group);
      groups.push(group);
    }
    group.notices.push(notice);
  }
  groups.sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0));
  return groups;
}

/** Returns the severity level of a stored value. Each unknown value and a missing value give `info`. */
export function severityOf(value) {
  return typeof value === 'string' && LEVELS.includes(value) ? value : 'info';
}

/** Returns the HTML of one notice. */
function renderNotice(notice) {
  const severity = severityOf(notice.severity);
  const unread = notice.read ? '' : ' data-unread="true"';
  return [
    `<li class="notice" data-notice="${escapeHtml(notice.id)}" data-severity="${severity}"${unread}>`,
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

/** Returns the HTML of the notice list. */
export function renderNoticeList() {
  return [
    '<section class="notices">',
    '<h2 class="notices__title">Notices</h2>',
    ...groupByDay(listNotices()).map(renderGroup),
    '</section>',
  ].join('\n');
}
