/** The members screen: the title, the search form, the export link, the bulk bar and the member table. */
import { formatDate } from '../../shared/format.js';
import { escapeHtml } from '../../shared/html.js';
import { badge, banner, button, checkbox, dataTable, emptyState, tableRow } from '#ui-kit';

import { COPY } from './copy.js';
import { bulkSummary, displayName, filterMembers, lastActiveLabel, orderMembers, roleLabel } from './model.js';

/** Returns the head of the screen: the title, the search form and the export link. */
function header(query) {
  const field = `<label for="member-search">${COPY.search}</label><input id="member-search" name="q" type="search" value="${escapeHtml(query)}">`;
  const search = `<form class="members__filter" id="members-filter" method="get" action="/admin/members">${field}</form>`;
  return `<header class="members__header"><h1 class="members__title">${COPY.title}</h1>${search}<a class="members__export" href="/admin/members/export.csv">${COPY.exportCsv}</a></header>`;
}

/** Returns the bulk bar for a selection. An empty selection gives no bar. */
function bulkBar(summary) {
  if (summary.count === 0) return '';
  const change = button({ label: COPY.changeRole, name: 'bulk', value: 'role', disabled: !summary.canChangeRole });
  const remove = button({ label: COPY.remove, kind: 'danger', name: 'bulk', value: 'remove', disabled: !summary.canRemove });
  return `<div class="members__bulk" role="toolbar" aria-label="${COPY.bulkActions}"><strong class="members__bulk-label">${escapeHtml(summary.label)}</strong>${change}${remove}</div>`;
}

/** Returns the cells of one member row. */
function rowCells(member, selected, now) {
  const box = checkbox({ name: 'select', value: member.id, label: `${COPY.selectOne} ${member.name}`, checked: selected });
  const person = `<span class="members__person"><b class="members__name">${escapeHtml(displayName(member.name))}</b><span class="members__email">${escapeHtml(member.email)}</span></span>`;
  const tone = member.role === 'owner' ? 'highlight' : 'neutral';
  return [box, person, badge({ label: roleLabel(member.role), tone }), escapeHtml(lastActiveLabel(member.lastActiveAt, now)), escapeHtml(formatDate(member.joinedAt))];
}

/** Returns the table of the members that show, with the selected rows marked. */
function memberTable(rows, wanted, now) {
  const allSelected = rows.length > 0 && rows.every((member) => wanted.has(member.id));
  const all = checkbox({ name: 'select-all', label: COPY.columnSelect, checked: allSelected });
  const columns = [
    { key: 'select', label: all },
    { key: 'member', label: COPY.columnMember },
    { key: 'role', label: COPY.columnRole },
    { key: 'lastActive', label: COPY.columnLastActive },
    { key: 'joined', label: COPY.columnJoined },
  ];
  const body = rows.map((member) => tableRow({ cells: rowCells(member, wanted.has(member.id), now), selected: wanted.has(member.id), attrs: { 'data-member-id': member.id } }));
  return dataTable({ id: 'members-table', columns, rows: body });
}

/** Returns what shows below the head for a status and a list of rows. */
function content({ status, query, rows, wanted, summary, now }) {
  if (status === 'loading') return banner({ text: COPY.loading });
  if (status === 'error') return banner({ text: COPY.loadError, tone: 'error', action: button({ label: COPY.retry }) });
  if (rows.length === 0 && query.trim() !== '') return emptyState({ title: `${COPY.noMatch} “${query}”` });
  return `${bulkBar(summary)}${memberTable(rows, wanted, now)}`;
}

/** Returns the HTML of the members screen. A state with only `viewer`, `members` and `query` gives the ready table with no selection. */
export function renderMembersPage({ viewer, members, query = '', selection = [], status = 'ready', now = new Date().toISOString() }) {
  const rows = orderMembers(filterMembers(members, query));
  const summary = bulkSummary(selection, members, viewer);
  const body = content({ status, query, rows, wanted: new Set(selection), summary, now });
  return `<section class="members">${header(query)}${body}</section>`;
}
