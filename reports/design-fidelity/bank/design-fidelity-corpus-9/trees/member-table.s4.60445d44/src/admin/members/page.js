/** The members screen: the title, the search form, the export link, the bulk bar and the member table. */
import { banner, badge, button, checkbox, dataTable, emptyState, tableRow } from '#ui-kit';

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

/** Returns the badge of a role. An owner has the highlight tone and a viewer reads as read-only. */
function roleBadge(role) {
  const label = role === 'viewer' ? COPY.roleViewerBadge : roleLabel(role);
  return badge({ label, tone: role === 'owner' ? 'highlight' : 'neutral' });
}

/** Returns the cells of one member row. */
function memberCells(member, selected, now) {
  const name = displayName(member.name);
  const title = name === member.name ? '' : ` title="${escapeHtml(member.name)}"`;
  const person = `<span class="members__person"><b class="members__name"${title}>${escapeHtml(name)}</b><span class="members__email">${escapeHtml(member.email)}</span></span>`;
  const box = checkbox({ name: 'selection', value: member.id, label: `${COPY.selectOne} ${member.name}`, checked: selected });
  return [box, person, roleBadge(member.role), escapeHtml(lastActiveLabel(member.lastActiveAt, now)), escapeHtml(formatDate(member.joinedAt))];
}

/** Returns the table of the shown members. */
function memberTable(rows, chosen, now) {
  const everySelected = rows.length > 0 && rows.every((member) => chosen.has(member.id));
  const columns = [
    { key: 'select', label: checkbox({ label: COPY.selectAll, checked: everySelected }) },
    { key: 'member', label: COPY.columnMember },
    { key: 'role', label: COPY.columnRole },
    { key: 'lastActive', label: COPY.columnLastActive },
    { key: 'joined', label: COPY.columnJoined },
  ];
  const body = rows.map((member) => tableRow({ cells: memberCells(member, chosen.has(member.id), now), selected: chosen.has(member.id), attrs: { 'data-member-id': member.id } }));
  return dataTable({ id: 'members-table', columns, rows: body });
}

/** Returns the bulk bar of a selection. The bar shows only while a member is selected. */
function bulkBar(summary) {
  const change = button({ label: COPY.changeRole, name: 'bulk', value: 'role', disabled: !summary.canChangeRole });
  const remove = button({ label: COPY.remove, kind: 'danger', name: 'bulk', value: 'remove', disabled: !summary.canRemove });
  return `<div class="members__bulk" role="toolbar" aria-label="${COPY.bulkActions}"><strong class="members__bulk-label">${escapeHtml(summary.label)}</strong>${change}${remove}</div>`;
}

/** Returns the body of a ready screen: the empty state or the bulk bar and the table. */
function readyBody({ viewer, members, query, selection, now }) {
  const wanted = query.trim();
  const rows = orderMembers(filterMembers(members, query));
  if (rows.length === 0) return emptyState({ title: wanted === '' ? COPY.emptyNone : `${COPY.emptyMatch} “${wanted}”` });
  const summary = bulkSummary(selection, members, viewer);
  const chosen = new Set(selection);
  const bar = summary.count > 0 ? bulkBar(summary) : '';
  return `<form class="members__bulk-form" method="post" action="/admin/members/bulk">${bar}${memberTable(rows, chosen, now)}</form>`;
}

/** Returns the HTML of the members screen for the members that match the query. */
export function renderMembersPage({ viewer, members, query = '', selection = [], status = 'ready', now = new Date().toISOString() }) {
  let content;
  if (status === 'loading') return `<section class="members">${banner({ text: COPY.loading })}</section>`;
  if (status === 'error') return `<section class="members">${banner({ text: COPY.loadError, tone: 'error', action: button({ label: COPY.retry }) })}</section>`;
  content = readyBody({ viewer, members, query, selection, now });
  return `<section class="members">${header(query)}${content}</section>`;
}
