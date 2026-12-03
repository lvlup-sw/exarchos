/** The members screen: the title, the search form, the export link, the bulk bar and the member table. */
import { badge, banner, button, checkbox, dataTable, emptyState, tableRow } from '#ui-kit';

import { formatDate } from '../../shared/format.js';
import { escapeHtml } from '../../shared/html.js';

import { COPY } from './copy.js';
import { bulkSummary, displayName, filterMembers, lastActiveLabel, orderMembers, roleLabel } from './model.js';

/** The columns of the member table. */
const COLUMNS = [
  { key: 'select', label: checkbox({ name: 'select-all', label: COPY.selectAll }) },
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

/** Returns the text of the role badge. A viewer shows as read-only in the table. */
function badgeLabel(role) {
  return role === 'viewer' ? COPY.readOnly : roleLabel(role);
}

/** Returns one body row. */
function row(member, selected, now) {
  const person = `<span class="members__person"><span class="members__name">${escapeHtml(displayName(member.name))}</span><span>${escapeHtml(member.email)}</span></span>`;
  const tone = member.role === 'owner' ? 'highlight' : 'neutral';
  const cells = [
    checkbox({ name: 'select', value: member.id, label: `Select ${member.name}`, checked: selected }),
    person,
    badge({ label: badgeLabel(member.role), tone }),
    escapeHtml(lastActiveLabel(member.lastActiveAt, now)),
    escapeHtml(formatDate(member.joinedAt)),
  ];
  return tableRow({ cells, selected, attrs: { 'data-member-id': member.id } });
}

/** Returns the bulk bar for a selection of one member or more. */
function bulkBar(summary) {
  const change = button({ label: COPY.changeRole, name: 'bulk', value: 'role', disabled: !summary.canChangeRole });
  const remove = button({ label: COPY.remove, kind: 'danger', name: 'bulk', value: 'remove', disabled: !summary.canRemove });
  return `<div class="members__bar" role="toolbar" aria-label="${COPY.bulkActions}"><strong>${escapeHtml(summary.label)}</strong>${change}${remove}</div>`;
}

/** Returns the part of the screen below the head. */
function body({ viewer, members, query, selection, status, now }) {
  if (status === 'loading') return banner({ text: COPY.loading });
  if (status === 'error') return banner({ text: COPY.loadError, tone: 'error', action: button({ label: COPY.retry, name: 'retry' }) });
  const rows = orderMembers(filterMembers(members, query));
  if (rows.length === 0) {
    const trimmed = query.trim();
    return emptyState({ title: trimmed === '' ? COPY.emptyNone : `No members match “${trimmed}”` });
  }
  const chosen = new Set(selection);
  const summary = bulkSummary(selection, members, viewer);
  const everyRow = rows.every((member) => chosen.has(member.id));
  const columns = COLUMNS.map((column) => (column.key === 'select' && everyRow ? { ...column, label: checkbox({ name: 'select-all', label: COPY.selectAll, checked: true }) } : column));
  const table = dataTable({ id: 'members-table', columns, rows: rows.map((member) => row(member, chosen.has(member.id), now)) });
  return `${summary.count > 0 ? bulkBar(summary) : ''}${table}`;
}

/** Returns the HTML of the members screen. */
export function renderMembersPage({ viewer, members, query = '', selection = [], status = 'ready', now = new Date().toISOString() }) {
  return `<section class="members">${header(query)}${body({ viewer, members, query, selection, status, now })}</section>`;
}
