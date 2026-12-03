/** The members screen: the title, the search form, the export link, the bulk bar and the member table. */
import { badge, banner, button, checkbox, dataTable, emptyState, tableRow } from '#ui-kit';

import { formatDate } from '../../shared/format.js';
import { attrs, escapeHtml } from '../../shared/html.js';

import { COPY } from './copy.js';
import { bulkSummary, displayName, filterMembers, lastActiveLabel, orderMembers, roleCounts, roleLabel } from './model.js';

/** Returns the head of the screen: the title, the search form and the export link. */
function header(query) {
  const field = `<label for="member-search">${COPY.search}</label><input id="member-search" name="q" type="search" value="${escapeHtml(query)}">`;
  const search = `<form class="members__filter" id="members-filter" method="get" action="/admin/members">${field}</form>`;
  return `<header class="members__header"><h1 class="members__title">${COPY.title}</h1>${search}<a class="members__export" href="/admin/members/export.csv">${COPY.exportCsv}</a></header>`;
}

/** Returns the bar of the bulk actions. */
function bulkBar(summary) {
  const change = button({ label: COPY.changeRole, type: 'submit', name: 'bulk', value: 'role', disabled: !summary.canChangeRole });
  const remove = button({ label: COPY.remove, kind: 'danger', type: 'submit', name: 'bulk', value: 'remove', disabled: !summary.canRemove });
  return `<div class="members__bar" role="toolbar" aria-label="${COPY.bulkActions}"><strong class="members__bar-label">${escapeHtml(summary.label)}</strong>${change}${remove}</div>`;
}

/** Returns the cell of a member: the name and below it the address. */
function personCell(member) {
  return `<span class="members__person"><b class="members__name"${attrs({ title: member.name })}>${escapeHtml(displayName(member.name))}</b><span class="members__email">${escapeHtml(member.email)}</span></span>`;
}

/** Returns the body row of one member. */
function memberRow(member, selected, now) {
  const tone = member.role === 'owner' ? 'highlight' : 'neutral';
  const label = COPY.roleBadges[member.role] ?? roleLabel(member.role);
  const box = checkbox({ name: 'selection', value: member.id, label: `Select ${member.name}`, checked: selected });
  const cells = [box, personCell(member), badge({ label, tone }), escapeHtml(lastActiveLabel(member.lastActiveAt, now)), escapeHtml(formatDate(member.joinedAt))];
  return tableRow({ cells, selected, attrs: { 'data-member-id': member.id } });
}

/** Returns the table of the rows that show. */
function memberTable(rows, chosen, now) {
  const all = rows.length > 0 && rows.every((member) => chosen.has(member.id));
  const columns = [
    { key: 'select', label: checkbox({ label: COPY.selectAll, checked: all }) },
    { key: 'member', label: COPY.columnMember },
    { key: 'role', label: COPY.columnRole },
    { key: 'lastActive', label: COPY.columnLastActive },
    { key: 'joined', label: COPY.columnJoined },
  ];
  return dataTable({ id: 'members-table', columns, rows: rows.map((member) => memberRow(member, chosen.has(member.id), now)) });
}

/** Returns the Try again button inside a form that reloads the screen with the same search. */
function retryForm(query) {
  const hidden = query === '' ? '' : `<input type="hidden" name="q" value="${escapeHtml(query)}">`;
  return `<form method="get" action="/admin/members">${hidden}${button({ label: COPY.tryAgain, type: 'submit' })}</form>`;
}

/** Returns the line with the number of members of each role in the whole team. */
function roleSummary(members) {
  const items = roleCounts(members).map(({ role, count }) => `<li class="members__summary-item">${escapeHtml(roleLabel(role))} ${count}</li>`);
  return `<ul class="members__summary" aria-label="${COPY.roleSummary}">${items.join('')}</ul>`;
}

/** Returns the part of the screen below its head. */
function body({ viewer, members, query, selection, status, now }) {
  if (status === 'loading') return banner({ text: COPY.loading });
  if (status === 'error') return banner({ text: COPY.loadError, tone: 'error', action: retryForm(query) });
  const rows = orderMembers(filterMembers(members, query));
  const wanted = query.trim();
  if (rows.length === 0 && wanted !== '') return emptyState({ title: `No members match “${wanted}”` });
  if (rows.length === 0 && members.length === 0) return emptyState({ title: COPY.emptyNone });
  const summary = bulkSummary(selection, members, viewer);
  const bar = summary.count > 0 ? bulkBar(summary) : '';
  const table = memberTable(rows, new Set(selection), now);
  return `${roleSummary(members)}<form class="members__bulk" method="post" action="/admin/members/bulk">${bar}${table}</form>`;
}

/** Returns the HTML of the members screen for the members that match the query. */
export function renderMembersPage({ viewer, members, query = '', selection = [], status = 'ready', now }) {
  return `<section class="members">${header(query)}${body({ viewer, members, query, selection, status, now })}</section>`;
}
