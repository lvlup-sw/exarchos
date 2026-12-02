/** The notice list of the admin console. */
import { clockTime, dayLabel } from '#day-kit';

import { listNotices } from '../inbox/notices.js';

/** The known severity levels. */
const LEVELS = ['info', 'warning', 'critical'];

/** Returns the UTC day of an ISO date-time, such as `2026-03-09`. */
function utcDay(iso) {
  return new Date(iso).toISOString().slice(0, 10);
}

/** Returns the groups of a list of notices, one for each day. */
export function groupByDay(notices) {
  const sorted = [...notices].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
  const groups = [];
  for (const notice of sorted) {
    const day = utcDay(notice.at);
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.notices.push(notice);
    else groups.push({ day, notices: [notice] });
  }
  return groups;
}

/** Returns the severity level of a stored value. */
export function severityOf(value) {
  return LEVELS.includes(value) ? value : 'info';
}

/** Escapes text for HTML. */
function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Returns the HTML of one notice. */
function renderNotice(notice) {
  const unread = notice.read ? '' : ' data-unread="true"';
  return `<li class="notice" data-notice="${escapeHtml(notice.id)}" data-severity="${severityOf(notice.severity)}"${unread}>
<span class="notice__title">${escapeHtml(notice.title)}</span>
${clockTime(notice.at)}
</li>`;
}

/** Returns the HTML of the notice list. */
export function renderNoticeList() {
  const groups = groupByDay(listNotices())
    .map(
      (group) => `<section class="notices__group" data-day="${group.day}">
<h3 class="notices__day">${dayLabel(group.day)}</h3>
<ul class="notices__items">
${group.notices.map(renderNotice).join('\n')}
</ul>
</section>`,
    )
    .join('\n');
  return `<section class="notices">
<h2 class="notices__title">Notices</h2>
${groups}
</section>`;
}
