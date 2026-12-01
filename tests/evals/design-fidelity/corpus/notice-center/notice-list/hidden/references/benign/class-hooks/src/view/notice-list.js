/** The notice list of the admin console. The inbox layer gives the notices, and the day kit writes each day and each time. */
import { clockTime, dayLabel } from '#day-kit';

import { listNotices } from '../inbox/notices.js';

/** The entity of each character that HTML text must not hold. */
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

/** Returns the text with each HTML special character as an entity. */
function escapeHtml(text) {
  return String(text).replace(/[&<>"]/g, (character) => ENTITIES[character]);
}

/** Returns the groups of a list of notices, one for each UTC day. The newest day and the newest notice are first. */
export function groupByDay(notices) {
  const stamped = notices.map((notice) => ({ notice, time: Date.parse(notice.at) }));
  stamped.sort((left, right) => right.time - left.time);
  return stamped.reduce((groups, { notice, time }) => {
    const day = new Date(time).toISOString().slice(0, 10);
    const last = groups.at(-1);
    if (last !== undefined && last.day === day) last.notices.push(notice);
    else groups.push({ day, notices: [notice] });
    return groups;
  }, []);
}

/** Returns the severity level of a stored value. A value that is no level gives `info`. */
export function severityOf(value) {
  switch (value) {
    case 'warning':
    case 'critical':
      return value;
    default:
      return 'info';
  }
}

/** Returns the HTML of one notice. The level and the unread state are a data attribute and a modifier class. */
function noticeItem(notice) {
  const level = severityOf(notice.severity);
  const classes = notice.read ? `notice notice--${level}` : `notice notice--${level} notice--unread`;
  const unread = notice.read ? '' : ' data-unread="true"';
  return [
    `<li class="${classes}" data-notice="${escapeHtml(notice.id)}" data-severity="${level}"${unread}>`,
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

/** Returns the HTML of the notice list, with the open notices of the inbox layer. */
export function renderNoticeList() {
  const groups = groupByDay(listNotices());
  return `<section class="notices"><h2 class="notices__title">Notices</h2>${groups.map(dayGroup).join('')}</section>`;
}
