/** The members screen: the title, the search form, the export link, the bulk bar and the member table. */
import { badge, banner, button, checkbox, dataTable, emptyState, tableRow } from '#ui-kit';

import { formatDate } from '../../shared/format.js';
import { escapeHtml } from '../../shared/html.js';

import { COPY } from './copy.js';
import { bulkSummary, displayName, filterMembers, lastActiveLabel, orderMembers, roleLabel } from './model.js';

/** The columns of the member table. */
const COLUMNS = [
  { key: 'select', label: '' },
  { key: 'name', label: COPY.columnName },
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

/** Returns the bulk bar of a selection, or no text for an empty selection. */
function bulkBar(summary) {
  if (summary.count === 0) return '';
  const change = button({ label: COPY.changeRole, name: 'bulk', value: 'role', disabled: !summary.canChangeRole });
  const remove = button({ label: COPY.remove, kind: 'danger', name: 'bulk', value: 'remove', disabled: !summary.canRemove });
  return `<div class="members__bulk" role="toolbar" aria-label="${COPY.bulkLabel}"><strong class="members__bulk-label">${escapeHtml(summary.label)}</strong>${change}${remove}</div>`;
}

/** Returns one body row of the table. */
function memberRow(member, selected, now) {
  const person = `<div class="members__person"><span class="members__name">${escapeHtml(displayName(member.name))}</span><span class="members__email">${escapeHtml(member.email)}</span></div>`;
  const tone = member.role === 'owner' ? 'highlight' : 'neutral';
  return tableRow({
    selected,
    attrs: { 'data-member-id': member.id },
    cells: [
      checkbox({ name: 'select', value: member.id, label: `${COPY.selectMember} ${member.name}`, checked: selected }),
      person,
      badge({ label: roleLabel(member.role), tone }),
      escapeHtml(lastActiveLabel(member.lastActiveAt, now)),
      escapeHtml(formatDate(member.joinedAt)),
    ],
  });
}

/** Returns the table of the rows that show. */
function memberTable(rows, selection, now) {
  const selectAll = checkbox({ name: 'select-all', value: 'all', label: COPY.selectAll, checked: rows.length > 0 && rows.every((member) => selection.includes(member.id)) });
  const columns = COLUMNS.map((column) => (column.key === 'select' ? { ...column, label: selectAll } : { ...column, label: escapeHtml(column.label) }));
  return dataTable({ id: 'members-table', columns, rows: rows.map((member) => memberRow(member, selection.includes(member.id), now)) });
}

/** Returns what shows below the head for the status and the search. */
function body({ viewer, members, query, selection, status, now }) {
  if (status === 'loading') return banner({ text: COPY.loading });
  if (status === 'error') return banner({ text: COPY.loadError, tone: 'error', action: button({ label: COPY.retry }) });
  const rows = orderMembers(filterMembers(members, query));
  if (rows.length === 0 && query.trim() !== '') return emptyState({ title: `${COPY.emptyPrefix}${query}${COPY.emptySuffix}` });
  return `${bulkBar(bulkSummary(selection, members, viewer))}${memberTable(rows, selection, now)}`;
}

/** Returns the HTML of the members screen. A state with no selection, status or time gives the ready table with no selected member. */
export function renderMembersPage({ viewer, members, query = '', selection = [], status = 'ready', now = new Date().toISOString() }) {
  return `<section class="members">${header(query)}${body({ viewer, members, query, selection, status, now })}</section>`;
}
