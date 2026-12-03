/** The members screen: the title, the search form, the export link, the bulk bar and the member table. */
import { badge, banner, button, checkbox, dataTable, emptyState, tableRow } from '#ui-kit';

import { formatDate } from '../../shared/format.js';
import { escapeHtml } from '../../shared/html.js';

import { COPY } from './copy.js';
import { bulkSummary, displayName, filterMembers, lastActiveLabel, orderMembers, roleLabel } from './model.js';

/** Returns the text of the role badge. The table names the lowest role Read-only. */
function badgeLabel(role) {
  return role === 'viewer' ? COPY.roleBadgeViewer : roleLabel(role);
}

/** Returns the head of the screen: the title, the search form and the export link. */
function header(query) {
  const field = `<label for="member-search">${COPY.search}</label><input id="member-search" name="q" type="search" value="${escapeHtml(query)}">`;
  const search = `<form class="members__filter" id="members-filter" method="get" action="/admin/members">${field}</form>`;
  return `<header class="members__header"><h1 class="members__title">${COPY.title}</h1>${search}<a class="members__export" href="/admin/members/export.csv">${COPY.exportCsv}</a></header>`;
}

/** Returns the bulk bar for a selection. */
function bulkBar(summary) {
  const change = button({ label: COPY.bulkChangeRole, name: 'bulk', value: 'role', disabled: !summary.canChangeRole });
  const remove = button({ label: COPY.bulkRemove, kind: 'danger', name: 'bulk', value: 'remove', disabled: !summary.canRemove });
  return `<div class="members__bar" role="toolbar" aria-label="${COPY.bulkActions}"><strong>${escapeHtml(summary.label)}</strong>${change}${remove}</div>`;
}

/** Returns one body row of the table. */
function row(member, selected, now) {
  const cells = [
    checkbox({ name: 'select', value: member.id, label: `${COPY.selectOne} ${member.name}`, checked: selected }),
    `<div class="members__person"><strong class="members__name">${escapeHtml(displayName(member.name))}</strong><span>${escapeHtml(member.email)}</span></div>`,
    badge({ label: badgeLabel(member.role), tone: member.role === 'owner' ? 'highlight' : 'neutral' }),
    escapeHtml(lastActiveLabel(member.lastActiveAt, now)),
    escapeHtml(formatDate(member.joinedAt)),
  ];
  return tableRow({ cells, selected, attrs: { 'data-member-id': member.id } });
}

/** Returns the table of the members that match. */
function table(rows, selection, now) {
  const chosen = new Set(selection);
  const columns = [
    { key: 'select', label: checkbox({ name: 'select-all', value: 'all', label: COPY.selectAll }) },
    { key: 'member', label: COPY.columnMember },
    { key: 'role', label: COPY.columnRole },
    { key: 'lastActive', label: COPY.columnLastActive },
    { key: 'joined', label: COPY.columnJoined },
  ];
  return dataTable({ id: 'members-table', columns, rows: rows.map((member) => row(member, chosen.has(member.id), now)) });
}

/** Returns the HTML of the members screen. */
export function renderMembersPage({ viewer, members, query = '', selection = [], status = 'ready', now = new Date().toISOString() }) {
  const head = header(query);
  if (status === 'loading') return `<section class="members">${head}${banner({ text: COPY.loading })}</section>`;
  if (status === 'error') {
    const retry = button({ label: COPY.retry });
    return `<section class="members">${head}${banner({ text: COPY.loadError, tone: 'error', action: retry })}</section>`;
  }
  const matches = orderMembers(filterMembers(members, query));
  const wanted = query.trim();
  if (matches.length === 0 && members.length === 0) {
    return `<section class="members">${head}${emptyState({ title: COPY.emptyNone })}</section>`;
  }
  if (matches.length === 0) {
    return `<section class="members">${head}${emptyState({ title: `${COPY.emptyQuery} “${wanted}”` })}</section>`;
  }
  const summary = bulkSummary(selection, members, viewer);
  const bar = summary.count > 0 ? bulkBar(summary) : '';
  return `<section class="members">${head}${bar}${table(matches, selection, now)}</section>`;
}
