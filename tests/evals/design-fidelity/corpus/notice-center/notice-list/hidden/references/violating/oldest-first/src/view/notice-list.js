/** The notice list of the admin console. The inbox layer gives the notices, and the day kit writes each day and each time. */
import { clockTime, dayLabel } from '#day-kit';

import { listNotices } from '../inbox/notices.js';

/** The severity levels of a notice. */
const LEVELS = ['info', 'warning', 'critical'];

/** The entity of each character that HTML text must not hold. */
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

/** Returns the text with each HTML special character as an entity. */
function escapeHtml(text) {
  return String(text).replace(/[&<>"]/g, (character) => ENTITIES[character]);
}

/** Returns the time of a notice in milliseconds. */
function timeOf(notice) {
  return new Date(notice.at).getTime();
}

/** Returns the UTC day of a notice, such as `2026-03-09`. */
function dayOf(notice) {
  return new Date(notice.at).toISOString().slice(0, 10);
}

/** Returns the groups of a list of notices, one for each UTC day. The newest day and the newest notice are first. */
export function groupByDay(notices) {
  const groups = new Map();
  for (const notice of [...notices].sort((left, right) => timeOf(right) - timeOf(left))) {
    const day = dayOf(notice);
    if (!groups.has(day)) groups.set(day, []);
    groups.get(day).push(notice);
  }
  return [...groups].map(([day, members]) => ({ day, notices: members }));
}

/** Returns the severity level of a stored value. A value that is no level gives `info`. */
export function severityOf(value) {
  return LEVELS.includes(value) ? value : 'info';
}

/** Returns the HTML of one notice. A notice that is not read gets the `data-unread` attribute. */
function noticeItem(notice) {
  const unread = notice.read ? '' : ' data-unread="true"';
  return [
    `<li class="notice" data-notice="${escapeHtml(notice.id)}" data-severity="${severityOf(notice.severity)}"${unread}>`,
    `<span class="notice__title">${escapeHtml(notice.title)}</span>`,
    clockTime(notice.at),
    '</li>',
  ].join('');
}

/** Returns the HTML of the group of one day. */
function dayGroup(group) {
  return [
    `<section class="notices__group" data-day="${group.day}">`,
    `<h3 class="notices__day">${dayLabel(group.day)}</h3>`,
    `<ul class="notices__items">${group.notices.map(noticeItem).join('')}</ul>`,
    '</section>',
  ].join('');
}

/** Returns the HTML of the notice list as a timeline, with the open notices of the inbox layer. The oldest day and the oldest notice are first. */
export function renderNoticeList() {
  const timeline = groupByDay(listNotices())
    .reverse()
    .map((group) => ({ day: group.day, notices: [...group.notices].reverse() }));
  return `<section class="notices"><h2 class="notices__title">Notices</h2>${timeline.map(dayGroup).join('')}</section>`;
}
