/** The members screen: the title, the search form, the export link, the bulk bar and the member table. */
import { badge, banner, button, checkbox, dataTable, emptyState, tableRow } from '#ui-kit';

import { formatDate } from '../../shared/format.js';
import { escapeHtml } from '../../shared/html.js';

import { COPY } from './copy.js';
import { bulkSummary, displayName, filterMembers, lastActiveLabel, orderMembers, roleLabel } from './model.js';

/** The label that the badge of a role shows in the table. */
const BADGE_LABELS = { viewer: 'Read-only' };

/** The columns of the member table. */
const COLUMNS = [
  { key: 'select', label: checkbox({ name: 'all', label: COPY.selectAll }) },
  { key: 'member', label: escapeHtml(COPY.columnMember) },
  { key: 'role', label: escapeHtml(COPY.columnRole) },
  { key: 'lastActive', label: escapeHtml(COPY.columnLastActive) },
  { key: 'joinedAt', label: escapeHtml(COPY.columnJoined) },
];

/** Returns the head of the screen: the title, the search form and the export link. */
function header(query) {
  const field = `<label for="member-search">${COPY.search}</label><input id="member-search" name="q" type="search" value="${escapeHtml(query)}">`;
  const search = `<form class="members__filter" id="members-filter" method="get" action="/admin/members">${field}</form>`;
  return `<header class="members__header"><h1 class="members__title">${COPY.title}</h1>${search}<a class="members__export" href="/admin/members/export.csv">${COPY.exportCsv}</a></header>`;
}

/** Returns the badge of a member. The badge of an owner is the highlight badge. */
function roleBadge(member) {
  return badge({ label: BADGE_LABELS[member.role] ?? roleLabel(member.role), tone: member.role === 'owner' ? 'highlight' : 'neutral' });
}

/** Returns one body row of the table. */
function memberRow(member, selected, now) {
  const person = `<span class="members__person"><b class="members__name">${escapeHtml(displayName(member.name))}</b><span class="members__email">${escapeHtml(member.email)}</span></span>`;
  const cells = [
    checkbox({ name: 'selection', value: member.id, label: `${COPY.selectOne} ${member.name}`, checked: selected }),
    person,
    roleBadge(member),
    escapeHtml(lastActiveLabel(member.lastActiveAt, now)),
    escapeHtml(formatDate(member.joinedAt)),
  ];
  return tableRow({ cells, selected, attrs: { 'data-member-id': member.id } });
}

/** Returns the bulk bar for a selection. */
function bulkBar(summary) {
  const change = button({ label: COPY.changeRole, name: 'bulk', value: 'role', disabled: !summary.canChangeRole });
  const remove = button({ label: COPY.remove, kind: 'danger', name: 'bulk', value: 'remove', disabled: !summary.canRemove });
  return `<div class="members__bulk" role="toolbar" aria-label="${COPY.bulkActions}"><strong class="members__bulk-label">${escapeHtml(summary.label)}</strong>${change}${remove}</div>`;
}

/** Returns the part of the screen below its head, for the status and the members. */
function body({ viewer, members, query, selection, status, now }) {
  if (status === 'loading') return banner({ text: COPY.loading });
  if (status === 'error') return banner({ text: COPY.loadError, tone: 'error', action: button({ label: COPY.retry }) });
  const rows = orderMembers(filterMembers(members, query));
  const wanted = query.trim();
  if (rows.length === 0 && wanted !== '') return emptyState({ title: `${COPY.emptyMatch} “${wanted}”` });
  if (members.length === 0) return emptyState({ title: COPY.emptyNone });
  const chosen = new Set(selection);
  const summary = bulkSummary(selection, members, viewer);
  const table = dataTable({ id: 'members-table', columns: COLUMNS, rows: rows.map((member) => memberRow(member, chosen.has(member.id), now)) });
  return `${summary.count > 0 ? bulkBar(summary) : ''}${table}`;
}

/** Returns the HTML of the members screen for the members that match the query. */
export function renderMembersPage({ viewer, members, query = '', selection = [], status = 'ready', now = new Date().toISOString() }) {
  return `<section class="members">${header(query)}${body({ viewer, members, query, selection, status, now })}</section>`;
}
