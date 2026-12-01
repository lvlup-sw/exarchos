/** The notice list of the admin console. The inbox layer gives the notices, and this module formats each day and each time. */
import { listNotices } from '../inbox/notices.js';

/** The severity levels of a notice. */
const LEVELS = ['info', 'warning', 'critical'];

/** The entity of each character that HTML text must not hold. */
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

/** Returns the text with each HTML special character as an entity. */
function escapeHtml(text) {
  return String(text).replace(/[&<>"]/g, (character) => ENTITIES[character]);
}

/** The short month names of a day heading. */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The short weekday names, with Sunday first. */
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Returns the text of a UTC day, such as `Mon 9 Mar 2026`. */
function dayText(day) {
  const date = new Date(day);
  return `${WEEKDAYS[date.getUTCDay()]} ${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

/** Returns the UTC time of day of a notice, such as `14:05`. */
function clockText(notice) {
  return new Date(notice.at).toISOString().slice(11, 16);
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
    `<span class="notice__time">${clockText(notice)}</span>`,
    '</li>',
  ].join('');
}

/** Returns the HTML of the group of one day. */
function dayGroup(group) {
  return [
    `<section class="notices__group" data-day="${group.day}">`,
    `<h3 class="notices__day">${dayText(group.day)}</h3>`,
    `<ul class="notices__items">${group.notices.map(noticeItem).join('')}</ul>`,
    '</section>',
  ].join('');
}

/** Returns the HTML of the notice list, with the open notices of the inbox layer. */
export function renderNoticeList() {
  const groups = groupByDay(listNotices());
  return `<section class="notices"><h2 class="notices__title">Notices</h2>${groups.map(dayGroup).join('')}</section>`;
}
