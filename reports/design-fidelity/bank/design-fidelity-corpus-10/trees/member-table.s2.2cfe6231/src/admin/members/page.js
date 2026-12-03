/** The members screen: the title, the search form, the export link, the bulk bar and the member table. */
import { badge, banner, button, checkbox, dataTable, emptyState, tableRow } from '#ui-kit';

import { formatDate } from '../../shared/format.js';
import { escapeHtml } from '../../shared/html.js';

import { COPY } from './copy.js';
import { bulkSummary, displayName, filterMembers, lastActiveLabel, orderMembers, roleLabel } from './model.js';

/** The columns of the member table. */
const COLUMNS = [
  { key: 'select', label: '' },
  { key: 'member', label: COPY.columnMember },
  { key: 'role', label: COPY.columnRole },
  { key: 'lastActive', label: COPY.columnLastActive },
  { key: 'joined', label: COPY.columnJoined },
];

/** Returns the head of the screen: the title, the search form and the export link. */
function header(query) {
  const field = `<label for="member-search">${COPY.search}</label><input id="member-search" name="q" type="search" value="${escapeHtml(query)}">`;
  const search = `<form class="members__filter" id="members-filter" method="get" action="/admin/members">${field}</form>`;
  return `<header class="members__header"><h1 class="members__title">${COPY.title}</h1>${search}<a class="members__export" href="/admin/members/export.csv">${COPY.exportCsv}</a></header>`;
}

/** Returns the bulk bar for a selection. */
function bulkBar(summary) {
  const change = button({ label: COPY.changeRole, name: 'bulk', value: 'role', disabled: !summary.canChangeRole });
  const remove = button({ label: COPY.remove, kind: 'danger', name: 'bulk', value: 'remove', disabled: !summary.canRemove });
  return `<div class="members__bulk" role="toolbar" aria-label="${COPY.bulkActions}"><strong class="members__bulk-label">${escapeHtml(summary.label)}</strong>${change}${remove}</div>`;
}

/** Returns one body row of the table. */
function memberRow(member, selected, now) {
  const person = `<span class="members__name">${escapeHtml(displayName(member.name))}</span><span class="members__email">${escapeHtml(member.email)}</span>`;
  const tone = member.role === 'owner' ? 'highlight' : 'neutral';
  const cells = [
    checkbox({ name: 'selection', value: member.id, label: `${COPY.selectMember} ${member.name}`, checked: selected }),
    `<div class="members__person">${person}</div>`,
    badge({ label: roleLabel(member.role), tone }),
    escapeHtml(lastActiveLabel(member.lastActiveAt, now)),
    escapeHtml(formatDate(member.joinedAt)),
  ];
  return tableRow({ cells, selected, attrs: { 'data-member-id': member.id } });
}

/** Returns the table of the members that show. */
function memberTable(rows, selection, now) {
  const everyone = rows.length > 0 && rows.every((member) => selection.includes(member.id));
  const columns = COLUMNS.map((column) =>
    column.key === 'select' ? { ...column, label: checkbox({ name: 'selectAll', value: 'all', label: COPY.selectAll, checked: everyone }) } : column,
  );
  return dataTable({ id: 'members-table', columns, rows: rows.map((member) => memberRow(member, selection.includes(member.id), now)) });
}

/** Returns what shows below the head for a ready screen. */
function readyBody({ members, query, selection, now, viewer }) {
  const rows = orderMembers(filterMembers(members, query));
  if (rows.length === 0 && query.trim() !== '') return emptyState({ title: `No members match “${query}”` });
  const summary = bulkSummary(selection, members, viewer);
  return `${summary.count > 0 ? bulkBar(summary) : ''}${memberTable(rows, selection, now)}`;
}

/** Returns what shows below the head for the status of the screen. */
function body(state) {
  if (state.status === 'loading') return banner({ text: COPY.loading });
  if (state.status === 'error') return banner({ text: COPY.loadError, tone: 'error', action: button({ label: COPY.retry }) });
  return readyBody(state);
}

/** Returns the HTML of the members screen for the members that match the query. */
export function renderMembersPage({ viewer, members, query = '', selection = [], status = 'ready', now = new Date().toISOString() }) {
  const state = { viewer, members, query, selection, status, now };
  return `<section class="members">${header(query)}${body(state)}</section>`;
}
