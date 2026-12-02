/** The members screen: the head, the bulk bar, and the member table or the state that stands in its place. */
import { badge, banner, button, checkbox, dataTable, emptyState, tableRow } from '#ui-kit';

import { formatDate } from '../../shared/format.js';
import { escapeHtml } from '../../shared/html.js';

import { COPY, noMatchTitle } from './copy.js';
import { badgeLabel, bulkSummary, displayName, filterMembers, lastActiveLabel, orderMembers } from './model.js';

/** The columns of the member table, from left to right. */
const COLUMNS = [
  { key: 'select', label: checkbox({ name: 'select-all', value: 'all', label: COPY.selectAll }) },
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

/** Returns the bulk bar for a selection summary, or an empty text when no member is selected. */
function bulkBar(summary) {
  if (summary.count === 0) return '';
  const changeRole = button({ label: COPY.bulkChangeRole, type: 'submit', name: 'bulk', value: 'role', disabled: !summary.canChangeRole });
  const remove = button({ label: COPY.bulkRemove, kind: 'danger', type: 'submit', name: 'bulk', value: 'remove', disabled: !summary.canRemove });
  const label = `<p class="members__bulk-label">${escapeHtml(summary.label)}</p>`;
  return `<div class="members__bulk" role="toolbar" aria-label="${COPY.bulkActions}">${label}${changeRole}${remove}</div>`;
}

/** Returns the Member cell: the name and, below it, the address. */
function memberCell(member) {
  const name = `<span class="members__name">${escapeHtml(displayName(member.name))}</span>`;
  return `${name}<span class="members__email">${escapeHtml(member.email)}</span>`;
}

/** Returns one body row of the table. */
function memberRow(member, selected, now) {
  const cells = [
    checkbox({ name: 'selection', value: member.id, label: `${COPY.selectMember} ${member.name}`, checked: selected }),
    memberCell(member),
    badge({ label: badgeLabel(member.role), tone: member.role === 'owner' ? 'highlight' : 'neutral' }),
    escapeHtml(lastActiveLabel(member.lastActiveAt, now)),
    escapeHtml(formatDate(member.joinedAt)),
  ];
  return tableRow({ cells, selected, attrs: { 'data-member-id': member.id } });
}

/** Returns the member table, or the empty state when no member matches. */
function tableOrEmpty(rows, selection, query, now) {
  const wanted = query.trim();
  if (rows.length === 0) return emptyState({ title: wanted === '' ? COPY.emptyNoMembers : noMatchTitle(wanted) });
  const ids = new Set(selection);
  return dataTable({ id: 'members-table', columns: COLUMNS, rows: rows.map((member) => memberRow(member, ids.has(member.id), now)) });
}

/** Returns what the screen shows below its head for a status. */
function body({ viewer, members, query, selection, status, now }) {
  if (status === 'loading') return banner({ text: COPY.loading });
  if (status === 'error') return banner({ text: COPY.loadError, tone: 'error', action: button({ label: COPY.retry }) });
  const summary = bulkSummary(selection, members, viewer);
  const rows = orderMembers(filterMembers(members, query));
  const content = `${bulkBar(summary)}${tableOrEmpty(rows, selection, query, now)}`;
  return `<form class="members__list" id="members-bulk" method="post" action="/admin/members/bulk">${content}</form>`;
}

/** Returns the HTML of the members screen. A state with no selection, no status and no time gives the ready table with no member selected. */
export function renderMembersPage({ viewer, members, query = '', selection = [], status = 'ready', now = new Date().toISOString() }) {
  return `<section class="members">${header(query)}${body({ viewer, members, query, selection, status, now })}</section>`;
}
