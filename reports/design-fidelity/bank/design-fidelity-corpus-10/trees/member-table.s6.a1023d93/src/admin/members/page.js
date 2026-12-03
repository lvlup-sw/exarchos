/** The members screen: the title, the search form, the export link, the bulk bar and the member table. */
import { badge, banner, button, checkbox, dataTable, emptyState, tableRow } from '#ui-kit';

import { formatDate } from '../../shared/format.js';
import { escapeHtml } from '../../shared/html.js';

import { COPY } from './copy.js';
import { bulkSummary, displayName, filterMembers, lastActiveLabel, orderMembers, roleLabel } from './model.js';

/** Returns the head of the screen: the title, the search form and the export link. */
function header(query) {
  const field = `<label for="member-search">${COPY.search}</label><input id="member-search" name="q" type="search" value="${escapeHtml(query)}">`;
  const search = `<form class="members__filter" id="members-filter" method="get" action="/admin/members">${field}</form>`;
  return `<header class="members__header"><h1 class="members__title">${COPY.title}</h1>${search}<a class="members__export" href="/admin/members/export.csv">${COPY.exportCsv}</a></header>`;
}

/** Returns the role badge of a member. The owner has the highlight tone. */
function roleBadge(member) {
  const label = member.role === 'viewer' ? COPY.roleViewer : roleLabel(member.role);
  return badge({ label, tone: member.role === 'owner' ? 'highlight' : 'neutral' });
}

/** Returns the cells of one member row. */
function cells(member, selected, now) {
  const person = `<span class="members__person"><b title="${escapeHtml(member.name)}">${escapeHtml(displayName(member.name))}</b><span>${escapeHtml(member.email)}</span></span>`;
  const box = checkbox({ name: 'selection', value: member.id, label: `${COPY.selectOne} ${member.name}`, checked: selected });
  return [box, person, roleBadge(member), escapeHtml(lastActiveLabel(member.lastActiveAt, now)), escapeHtml(formatDate(member.joinedAt))];
}

/** Returns the table of the visible members. */
function table(rows, selected, now) {
  const everyRow = rows.length > 0 && rows.every((member) => selected.has(member.id));
  const columns = [
    { key: 'select', label: checkbox({ name: 'select-all', value: 'all', label: COPY.selectAll, checked: everyRow }) },
    { key: 'member', label: COPY.columnMember },
    { key: 'role', label: COPY.columnRole },
    { key: 'lastActive', label: COPY.columnLastActive },
    { key: 'joined', label: COPY.columnJoined },
  ];
  const body = rows.map((member) => {
    const on = selected.has(member.id);
    return tableRow({ cells: cells(member, on, now), selected: on, attrs: { 'data-member-id': member.id } });
  });
  return dataTable({ id: 'members-table', columns, rows: body });
}

/** Returns the bulk bar for a selection of one member or more. */
function bulkBar(summary) {
  const change = button({ label: COPY.bulkChangeRole, type: 'submit', name: 'bulk', value: 'role', disabled: !summary.canChangeRole });
  const remove = button({ label: COPY.bulkRemove, kind: 'danger', type: 'submit', name: 'bulk', value: 'remove', disabled: !summary.canRemove });
  return `<div class="members__bulk" role="toolbar" aria-label="${COPY.bulkActions}"><strong>${escapeHtml(summary.label)}</strong>${change}${remove}</div>`;
}

/** Returns what the screen shows below its head. */
function content({ viewer, members, query, selection, status, now }) {
  if (status === 'loading') return banner({ text: COPY.loading });
  if (status === 'error') return banner({ text: COPY.loadError, tone: 'error', action: button({ label: COPY.retry }) });
  const rows = orderMembers(filterMembers(members, query));
  if (rows.length === 0) {
    const wanted = query.trim();
    return emptyState({ title: wanted === '' ? COPY.emptyNone : `No members match “${wanted}”` });
  }
  const summary = bulkSummary(selection, members, viewer);
  const bar = summary.count > 0 ? bulkBar(summary) : '';
  const picked = new Set(selection);
  return `<form class="members__bulkform" id="members-bulk" method="post" action="/admin/members/bulk">${bar}${table(rows, picked, now)}</form>`;
}

/** Returns the HTML of the members screen for the members that match the query. */
export function renderMembersPage({ viewer, members, query = '', selection = [], status = 'ready', now = new Date().toISOString() }) {
  return `<section class="members">${header(query)}${content({ viewer, members, query, selection, status, now })}</section>`;
}
