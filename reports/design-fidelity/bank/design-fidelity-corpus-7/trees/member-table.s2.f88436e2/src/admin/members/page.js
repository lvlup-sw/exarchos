/** The members screen: the title, the search form, the export link, the bulk bar and the member table. */
import { badge, banner, button, checkbox, dataTable, emptyState, tableRow } from '#ui-kit';

import { formatDate } from '../../shared/format.js';
import { escapeHtml } from '../../shared/html.js';

import { COPY } from './copy.js';
import { bulkSummary, displayName, displayRole, filterMembers, lastActiveLabel, orderMembers } from './model.js';

/** The columns of the member table. */
const COLUMNS = [
  { key: 'select', label: checkbox({ name: 'select-all', label: COPY.columnSelect }) },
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

/** Returns the bulk bar of a selection, or nothing for an empty selection. */
function bulkBar(summary) {
  if (summary.count === 0) return '';
  const change = button({ label: COPY.bulkChangeRole, name: 'bulk', value: 'role', disabled: !summary.canChangeRole });
  const remove = button({ label: COPY.bulkRemove, kind: 'danger', name: 'bulk', value: 'remove', disabled: !summary.canRemove });
  return `<div class="members__bulk" role="toolbar" aria-label="${COPY.bulkActions}"><strong class="members__bulk-label">${escapeHtml(summary.label)}</strong>${change}${remove}</div>`;
}

/** Returns one body row of the table. */
function memberRow(member, selected, now) {
  const person = `<span class="members__person"><b class="members__name">${escapeHtml(displayName(member.name))}</b><span class="members__email">${escapeHtml(member.email)}</span></span>`;
  const tone = member.role === 'owner' ? 'highlight' : 'neutral';
  const cells = [
    checkbox({ name: 'select', value: member.id, label: `${COPY.selectOne} ${member.name}`, checked: selected }),
    person,
    badge({ label: displayRole(member.role), tone }),
    escapeHtml(lastActiveLabel(member.lastActiveAt, now)),
    escapeHtml(formatDate(member.joinedAt)),
  ];
  return tableRow({ cells, selected, attrs: { 'data-member-id': member.id } });
}

/** Returns what stands in the place of the table, or the table itself for a ready list. */
function content({ status, rows, query, selected, now }) {
  if (status === 'loading') return banner({ text: COPY.loading });
  if (status === 'error') return banner({ text: COPY.loadError, tone: 'error', action: button({ label: COPY.retry, name: 'retry', value: 'retry' }) });
  if (rows.length === 0) return emptyState({ title: query.trim() === '' ? COPY.emptyNone : `${COPY.emptyQuery} “${query}”` });
  return dataTable({ id: 'members-table', columns: COLUMNS, rows: rows.map((member) => memberRow(member, selected.has(member.id), now)) });
}

/** Returns the HTML of the members screen for the members that match the query. */
export function renderMembersPage({ viewer, members, query = '', selection = [], status = 'ready', now = new Date().toISOString() }) {
  const rows = orderMembers(filterMembers(members, query));
  const summary = bulkSummary(selection, members, viewer);
  const selected = new Set(selection);
  const bar = status === 'ready' ? bulkBar(summary) : '';
  return `<section class="members">${header(query)}${bar}${content({ status, rows, query, selected, now })}</section>`;
}
