/** The members screen: the title, the search form, the export link, the bulk bar and the member table. */
import { badge, banner, button, checkbox, dataTable, emptyState, tableRow } from '#ui-kit';

import { formatDate } from '../../shared/format.js';
import { escapeHtml } from '../../shared/html.js';

import { COPY } from './copy.js';
import { badgeLabel, bulkSummary, displayName, filterMembers, lastActiveLabel, orderMembers } from './model.js';

/** The columns of the member table. The head cell of the first column holds the checkbox of the table. */
function columns(allSelected) {
  const selectAll = checkbox({ name: 'select-all', label: COPY.selectAll, checked: allSelected });
  return [
    { key: 'select', label: selectAll },
    { key: 'member', label: COPY.columnMember },
    { key: 'role', label: COPY.columnRole },
    { key: 'lastActive', label: COPY.columnLastActive },
    { key: 'joinedAt', label: COPY.columnJoined },
  ];
}

/** Returns the head of the screen: the title, the search form and the export link. */
function header(query) {
  const field = `<label for="member-search">${COPY.search}</label><input id="member-search" name="q" type="search" value="${escapeHtml(query)}">`;
  const search = `<form class="members__filter" id="members-filter" method="get" action="/admin/members">${field}</form>`;
  return `<header class="members__header"><h1 class="members__title">${COPY.title}</h1>${search}<a class="members__export" href="/admin/members/export.csv">${COPY.exportCsv}</a></header>`;
}

/** Returns the bulk bar of a selection, or an empty text for an empty selection. */
function bulkBar(summary) {
  if (summary.count === 0) return '';
  const role = button({ label: COPY.changeRole, name: 'bulk', value: 'role', disabled: !summary.canChangeRole });
  const remove = button({ label: COPY.remove, kind: 'danger', name: 'bulk', value: 'remove', disabled: !summary.canRemove });
  return `<div class="members__bulk" role="toolbar" aria-label="${COPY.bulkActions}"><strong class="members__bulk-label">${escapeHtml(summary.label)}</strong>${role}${remove}</div>`;
}

/** Returns the row of one member. */
function memberRow(member, selected, now) {
  const name = displayName(member.name);
  const person = `<b class="members__name">${escapeHtml(name)}</b><span class="members__email">${escapeHtml(member.email)}</span>`;
  const tone = member.role === 'owner' ? 'highlight' : 'neutral';
  return tableRow({
    selected,
    attrs: { 'data-member-id': member.id },
    cells: [
      checkbox({ name: 'select', value: member.id, label: `Select ${name}`, checked: selected }),
      person,
      badge({ label: badgeLabel(member.role), tone }),
      escapeHtml(lastActiveLabel(member.lastActiveAt, now)),
      escapeHtml(formatDate(member.joinedAt)),
    ],
  });
}

/** Returns the empty state of a list with no row to show. */
function emptyList(query) {
  const title = query.trim() === '' ? COPY.emptyList : `No members match “${query}”`;
  return emptyState({ title });
}

/** Returns the table and the bulk bar of a ready list. */
function readyList({ viewer, members, query, selection, now }) {
  const rows = orderMembers(filterMembers(members, query));
  if (rows.length === 0 && query.trim() !== '') return emptyList(query);
  if (members.length === 0) return emptyList(query);
  const chosen = new Set(selection);
  const allSelected = rows.length > 0 && rows.every((member) => chosen.has(member.id));
  const table = dataTable({ id: 'members-table', columns: columns(allSelected), rows: rows.map((member) => memberRow(member, chosen.has(member.id), now)) });
  return `${bulkBar(bulkSummary(selection, members, viewer))}${table}`;
}

/** Returns what the screen shows below its head for a status. */
function body(state) {
  if (state.status === 'loading') return banner({ text: COPY.loading });
  if (state.status === 'error') return banner({ text: COPY.loadError, tone: 'error', action: button({ label: COPY.tryAgain }) });
  return readyList(state);
}

/** Returns the HTML of the members screen. A state with no selection, status or time gives the ready table with nobody selected. */
export function renderMembersPage({ viewer, members, query = '', selection = [], status = 'ready', now = new Date().toISOString() }) {
  return `<section class="members">${header(query)}${body({ viewer, members, query, selection, status, now })}</section>`;
}
