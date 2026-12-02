/** The notice list of the admin console. It groups the open notices by UTC day and renders the list as HTML. */
import { clockTime, dayLabel } from '#day-kit';

import { listNotices } from '../inbox/notices.js';

/** The severity levels of a notice. */
const SEVERITIES = ['info', 'warning', 'critical'];

/** The level of a value that is missing or is not a level. */
const DEFAULT_SEVERITY = 'info';

/** The length of the day part of an ISO date-time, such as `2026-03-09`. */
const ISO_DAY_LENGTH = 10;

/** The HTML entity of each character that is not safe in text or in an attribute value. */
const HTML_ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Returns a text with its unsafe HTML characters replaced by entities. */
function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (char) => HTML_ENTITIES[char]);
}

/** Returns the date of the time of a notice. A time that is no date gives a `RangeError`. */
function dateOf(notice) {
  const date = new Date(notice.at);
  if (Number.isNaN(date.getTime())) throw new RangeError(`notice ${notice.id} has no valid time: ${notice.at}`);
  return date;
}

/** Returns the groups of a list of notices, one for each UTC day. The newest day is first, and in a group the newest notice is first. */
export function groupByDay(notices) {
  const dated = notices.map((notice) => ({ notice, date: dateOf(notice) }));
  dated.sort((a, b) => b.date.getTime() - a.date.getTime());
  const groups = new Map();
  for (const { notice, date } of dated) {
    const day = date.toISOString().slice(0, ISO_DAY_LENGTH);
    if (!groups.has(day)) groups.set(day, { day, notices: [] });
    groups.get(day).notices.push(notice);
  }
  return [...groups.values()];
}

/** Returns the severity level of a stored value. A missing value and each value that is not a level give `info`. */
export function severityOf(value) {
  return SEVERITIES.includes(value) ? value : DEFAULT_SEVERITY;
}

/** Returns the HTML of one notice. Only a notice that is not read gets the `data-unread` attribute. */
function renderNotice(notice) {
  const unread = notice.read === true ? '' : ' data-unread="true"';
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

/** Returns the HTML of the notice list. It shows the open notices of the inbox layer. */
export function renderNoticeList() {
  return [
    '<section class="notices">',
    '<h2 class="notices__title">Notices</h2>',
    ...groupByDay(listNotices()).map(renderGroup),
    '</section>',
  ].join('\n');
}
