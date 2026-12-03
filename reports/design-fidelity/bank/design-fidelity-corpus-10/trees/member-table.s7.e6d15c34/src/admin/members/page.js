/** The members screen: the title, the search form, the export link, the bulk bar and the member table. */
import { escapeHtml } from '../../shared/html.js';
import { formatDate } from '../../shared/format.js';
import { badge, banner, button, checkbox, dataTable, emptyState, tableRow } from '#ui-kit';

import { COPY } from './copy.js';
import { bulkSummary, displayName, filterMembers, lastActiveLabel, orderMembers, roleLabel } from './model.js';

/** The columns of the member table. */
const COLUMNS = [
  { key: 'select', label: checkbox({ label: COPY.selectAll }) },
  { key: 'member', label: escapeHtml(COPY.columnMember) },
  { key: 'role', label: escapeHtml(COPY.columnRole) },
  { key: 'lastActive', label: escapeHtml(COPY.columnLastActive) },
  { key: 'joined', label: escapeHtml(COPY.columnJoined) },
];

/** Returns the head of the screen: the title, the search form and the export link. */
function header(query) {
  const field = `<label for="member-search">${COPY.search}</label><input id="member-search" name="q" type="search" value="${escapeHtml(query)}">`;
  const search = `<form class="members__filter" id="members-filter" method="get" action="/admin/members">${field}</form>`;
  return `<header class="members__header"><h1 class="members__title">${COPY.title}</h1>${search}<a class="members__export" href="/admin/members/export.csv">${COPY.exportCsv}</a></header>`;
}

/** Returns the text of a role badge. A viewer shows as read-only. */
function badgeLabel(member) {
  return member.role === 'viewer' ? COPY.viewerBadge : roleLabel(member.role);
}

/** Returns one body row of the table. */
function row(member, selected, now) {
  const person = `<span class="members__person"><span class="members__name">${escapeHtml(displayName(member.name))}</span><span>${escapeHtml(member.email)}</span></span>`;
  const tone = member.role === 'owner' ? 'highlight' : 'neutral';
  const box = checkbox({ name: 'selection', value: member.id, label: `${COPY.selectOne} ${displayName(member.name)}`, checked: selected });
  const cells = [box, person, badge({ label: badgeLabel(member), tone }), escapeHtml(lastActiveLabel(member.lastActiveAt, now)), escapeHtml(formatDate(member.joinedAt))];
  return tableRow({ cells, selected, attrs: { 'data-member-id': member.id } });
}

/** Returns the bulk bar of a selection. */
function bulkBar(summary) {
  const change = button({ label: COPY.bulkChangeRole, name: 'bulk', value: 'role', disabled: !summary.canChangeRole });
  const remove = button({ label: COPY.bulkRemove, kind: 'danger', name: 'bulk', value: 'remove', disabled: !summary.canRemove });
  return `<div class="members__bar" role="toolbar" aria-label="${COPY.bulkActions}"><strong>${escapeHtml(summary.label)}</strong>${change}${remove}</div>`;
}

/** Returns what stands below the head for a ready list. */
function body({ viewer, members, query, selection, now }) {
  const shown = orderMembers(filterMembers(members, query));
  if (shown.length === 0) {
    const title = query.trim() === '' ? COPY.emptyTeam : `${COPY.emptySearchOpen}${query}${COPY.emptySearchClose}`;
    return emptyState({ title });
  }
  const chosen = new Set(selection);
  const summary = bulkSummary(selection, members, viewer);
  const rows = shown.map((member) => row(member, chosen.has(member.id), now));
  const table = dataTable({ id: 'members-table', columns: COLUMNS, rows });
  const bar = summary.count > 0 ? bulkBar(summary) : '';
  return `<form class="members__bulk" method="post" action="/admin/members/bulk">${bar}${table}</form>`;
}

/** Returns the HTML of the members screen. */
export function renderMembersPage({ viewer, members, query = '', selection = [], status = 'ready', now = new Date().toISOString() }) {
  let content;
  if (status === 'loading') content = banner({ text: COPY.loading });
  else if (status === 'error') content = banner({ text: COPY.loadError, tone: 'error', action: button({ label: COPY.retry }) });
  else content = body({ viewer, members, query, selection, now });
  return `<section class="members">${header(query)}${content}</section>`;
}
