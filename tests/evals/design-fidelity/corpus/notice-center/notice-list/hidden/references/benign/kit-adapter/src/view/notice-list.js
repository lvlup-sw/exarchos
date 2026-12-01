/** The notice list of the admin console. The inbox layer gives the notices, and the modules beside this one group them and write each day and each time. */
import { listNotices } from '../inbox/notices.js';

import { groupByDay, severityOf } from './grouping.js';
import { dayHeading, noticeTime } from './when.js';

export { groupByDay, severityOf } from './grouping.js';

/** The entity of each character that HTML text must not hold. */
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

/** Returns the text with each HTML special character as an entity. */
function escapeHtml(text) {
  return String(text).replace(/[&<>"]/g, (character) => ENTITIES[character]);
}

/** Returns the HTML of one notice. A notice that is not read gets the `data-unread` attribute. */
function noticeItem(notice) {
  const unread = notice.read ? '' : ' data-unread="true"';
  const open = `<li class="notice" data-notice="${escapeHtml(notice.id)}" data-severity="${severityOf(notice.severity)}"${unread}>`;
  return `${open}<span class="notice__title">${escapeHtml(notice.title)}</span>${noticeTime(notice)}</li>`;
}

/** Returns the HTML of the group of one day. */
function dayGroup(group) {
  const items = group.notices.map(noticeItem).join('');
  return `<section class="notices__group" data-day="${group.day}">${dayHeading(group.day)}<ul class="notices__items">${items}</ul></section>`;
}

/** Returns the HTML of the notice list, with the open notices of the inbox layer. */
export function renderNoticeList() {
  const groups = groupByDay(listNotices()).map(dayGroup);
  return `<section class="notices"><h2 class="notices__title">Notices</h2>${groups.join('')}</section>`;
}
