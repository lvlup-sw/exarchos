/** The members screen: the title, the search form, the export link and the member table. */
import { badge, banner, button, checkbox, dataTable, emptyState, escapeHtml, tableRow } from '#ui-kit';

import { formatDate } from '../../shared/format.js';

import { COPY } from './copy.js';
import { bulkSummary, displayName, filterMembers, lastActiveLabel, orderMembers, roleBadgeLabel } from './model.js';

/** Returns the head of the screen: the title, the search form and the export link. */
function header(query) {
  const field = `<label for="member-search">${COPY.search}</label><input id="member-search" name="q" type="search" value="${escapeHtml(query)}">`;
  const search = `<form class="members__filter" id="members-filter" method="get" action="/admin/members">${field}</form>`;
  return `<header class="members__header"><h1 class="members__title">${COPY.title}</h1>${search}<a class="members__export" href="/admin/members/export.csv">${COPY.exportCsv}</a></header>`;
}

/** Returns the columns of the table. The first head cell holds the checkbox that selects each member. */
function columns(allSelected) {
  const all = checkbox({ name: 'select-all', label: COPY.selectAll, checked: allSelected });
  return [
    { key: 'select', label: all },
    { key: 'member', label: COPY.columnMember },
    { key: 'role', label: COPY.columnRole },
    { key: 'lastActive', label: COPY.columnLastActive },
    { key: 'joined', label: COPY.columnJoined },
  ];
}

/** Returns the row of one member. */
function memberRow(member, selected, now) {
  const person = `<span class="members__person"><b class="members__name">${escapeHtml(displayName(member.name))}</b><span class="members__email">${escapeHtml(member.email)}</span></span>`;
  const tone = member.role === 'owner' ? 'highlight' : 'neutral';
  const cells = [
    checkbox({ name: 'selection', value: member.id, label: `${COPY.selectMember} ${member.name}`, checked: selected }),
    person,
    badge({ label: roleBadgeLabel(member.role), tone }),
    escapeHtml(lastActiveLabel(member.lastActiveAt, now)),
    escapeHtml(formatDate(member.joinedAt)),
  ];
  return tableRow({ cells, selected, attrs: { 'data-member-id': member.id } });
}

/** Returns the bulk bar of a selection. */
function bulkBar(summary) {
  const change = button({ label: COPY.bulkChangeRole, name: 'bulk', value: 'role', disabled: !summary.canChangeRole });
  const remove = button({ label: COPY.bulkRemove, kind: 'danger', name: 'bulk', value: 'remove', disabled: !summary.canRemove });
  return `<div class="members__bar" role="toolbar" aria-label="${COPY.bulkActions}"><strong class="members__count">${escapeHtml(summary.label)}</strong>${change}${remove}</div>`;
}

/** Returns the title of the empty state. */
function emptyTitle(query) {
  const text = query.trim();
  return text === '' ? COPY.emptyNone : `No members match “${text}”`;
}

/** Returns the part of the screen below its head, for the status of the screen. */
function content({ members, query, selection, status, now, viewer }) {
  if (status === 'loading') return banner({ text: COPY.loading });
  if (status === 'error') return banner({ text: COPY.loadError, tone: 'error', action: button({ label: COPY.retry, name: 'retry', value: 'members' }) });
  const rows = orderMembers(filterMembers(members, query));
  if (rows.length === 0) return emptyState({ title: emptyTitle(query) });
  const wanted = new Set(selection);
  const summary = bulkSummary(selection, members, viewer);
  const bar = summary.count > 0 ? bulkBar(summary) : '';
  const allSelected = rows.every((member) => wanted.has(member.id));
  const table = dataTable({ id: 'members-table', columns: columns(allSelected), rows: rows.map((member) => memberRow(member, wanted.has(member.id), now)) });
  return `${bar}${table}`;
}

/** Returns the HTML of the members screen for the members that match the query. */
export function renderMembersPage({ viewer, members, query = '', selection = [], status = 'ready', now = new Date().toISOString() }) {
  return `<section class="members">${header(query)}${content({ members, query, selection, status, now, viewer })}</section>`;
}
