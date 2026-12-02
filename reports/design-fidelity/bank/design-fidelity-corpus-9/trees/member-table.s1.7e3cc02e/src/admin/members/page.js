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

/** Returns the bulk bar of a selection. */
function bulkBar(summary) {
  const change = button({ label: COPY.changeRole, name: 'bulk', value: 'role', disabled: !summary.canChangeRole });
  const remove = button({ label: COPY.remove, kind: 'danger', name: 'bulk', value: 'remove', disabled: !summary.canRemove });
  return `<div class="members__bulk" role="toolbar" aria-label="${COPY.bulkActions}"><strong class="members__bulk-label">${escapeHtml(summary.label)}</strong>${change}${remove}</div>`;
}

/** Returns one body row of the member table. */
function memberRow(member, selected, now) {
  const person = `<span class="members__name">${escapeHtml(displayName(member.name))}</span><span class="members__email">${escapeHtml(member.email)}</span>`;
  const tone = member.role === 'owner' ? 'highlight' : 'neutral';
  const cells = [
    checkbox({ name: 'select', value: member.id, label: `${COPY.selectOne} ${member.name}`, checked: selected }),
    person,
    badge({ label: roleLabel(member.role), tone }),
    escapeHtml(lastActiveLabel(member.lastActiveAt, now)),
    escapeHtml(formatDate(member.joinedAt)),
  ];
  return tableRow({ cells, selected, attrs: { 'data-member-id': member.id } });
}

/** Returns the member table for the rows that show. */
function memberTable(rows, selection, now) {
  const all = rows.length > 0 && rows.every((member) => selection.includes(member.id));
  const columns = COLUMNS.map((column, index) => (index === 0 ? { ...column, label: checkbox({ name: 'select-all', label: COPY.selectAll, checked: all }) } : column));
  return dataTable({ id: 'members-table', columns, rows: rows.map((member) => memberRow(member, selection.includes(member.id), now)) });
}

/** Returns the HTML of the members screen for the members that match the query. */
export function renderMembersPage({ viewer, members, query = '', selection = [], status = 'ready', now = new Date().toISOString() }) {
  const head = header(query);
  if (status === 'loading') return `<section class="members">${head}${banner({ text: COPY.loading })}</section>`;
  if (status === 'error') {
    const retry = button({ label: COPY.retry, name: 'retry' });
    return `<section class="members">${head}${banner({ text: COPY.loadError, tone: 'error', action: retry })}</section>`;
  }
  const rows = orderMembers(filterMembers(members, query));
  if (rows.length === 0 && query.trim() !== '') {
    return `<section class="members">${head}${emptyState({ title: `${COPY.noMatch} “${query}”` })}</section>`;
  }
  const summary = bulkSummary(selection, members, viewer);
  const bar = summary.count > 0 ? bulkBar(summary) : '';
  return `<section class="members">${head}${bar}${memberTable(rows, selection, now)}</section>`;
}
