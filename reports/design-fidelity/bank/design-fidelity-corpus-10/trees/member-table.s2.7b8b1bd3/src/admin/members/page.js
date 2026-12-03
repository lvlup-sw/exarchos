/** The members screen: the title, the search form, the export link and the member table. */
import { badge, banner, button, checkbox, dataTable, emptyState, tableRow } from '#ui-kit';

import { formatDate } from '../../shared/format.js';
import { escapeHtml } from '../../shared/html.js';

import { COPY } from './copy.js';
import { bulkSummary, displayName, filterMembers, lastActiveLabel, orderMembers } from './model.js';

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

/** Returns the badge of a role. An owner has the highlight tone. */
function roleBadge(role) {
  return badge({ label: COPY.roleBadges[role] ?? role, tone: role === 'owner' ? 'highlight' : 'neutral' });
}

/** Returns one body row of the table. */
function memberRow(member, selected, now) {
  const person = `<span class="members__person"><b class="members__name">${escapeHtml(displayName(member.name))}</b><span class="members__email">${escapeHtml(member.email)}</span></span>`;
  const cells = [
    checkbox({ name: 'selection', value: member.id, label: `${COPY.selectMember} ${member.name}`, checked: selected }),
    person,
    roleBadge(member.role),
    escapeHtml(lastActiveLabel(member.lastActiveAt, now)),
    escapeHtml(formatDate(member.joinedAt)),
  ];
  return tableRow({ cells, selected, attrs: { 'data-member-id': member.id } });
}

/** Returns the bulk bar for a selection. */
function bulkBar(summary) {
  const role = button({ label: COPY.changeRole, name: 'bulk', value: 'role', disabled: !summary.canChangeRole });
  const remove = button({ label: COPY.remove, kind: 'danger', name: 'bulk', value: 'remove', disabled: !summary.canRemove });
  return `<div class="members__bar" role="toolbar" aria-label="${COPY.bulkActions}"><strong>${escapeHtml(summary.label)}</strong>${role}${remove}</div>`;
}

/** Returns the bulk bar and the table of the visible members, in one form. */
function listing(rows, summary, selection, now) {
  const chosen = new Set(selection);
  const all = rows.length > 0 && rows.every((member) => chosen.has(member.id));
  const columns = COLUMNS.map((column) => (column.key === 'select' ? { ...column, label: checkbox({ label: COPY.columnSelect, checked: all }) } : column));
  const table = dataTable({ id: 'members-table', columns, rows: rows.map((member) => memberRow(member, chosen.has(member.id), now)) });
  const bar = summary.count > 0 ? bulkBar(summary) : '';
  return `<form class="members__bulk" method="post" action="/admin/members/bulk">${bar}${table}</form>`;
}

/** Returns what stands below the head for the state of the screen. */
function body({ viewer, members, query, selection, status, now }) {
  if (status === 'loading') return banner({ text: COPY.loading });
  if (status === 'error') return banner({ text: COPY.loadError, tone: 'error', action: button({ label: COPY.retry }) });
  const wanted = query.trim();
  const rows = orderMembers(filterMembers(members, query));
  if (members.length === 0 && wanted === '') return emptyState({ title: COPY.emptyNone });
  if (rows.length === 0) return emptyState({ title: `${COPY.emptySearch} “${wanted}”` });
  return listing(rows, bulkSummary(selection, members, viewer), selection, now);
}

/** Returns the HTML of the members screen for the members that match the query. */
export function renderMembersPage({ viewer, members, query = '', selection = [], status = 'ready', now }) {
  return `<section class="members">${header(query)}${body({ viewer, members, query, selection, status, now })}</section>`;
}
