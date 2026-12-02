/** The members screen: the title, the search form, the export link, the bulk bar and the member table. */
import { badge, banner, button, checkbox, dataTable, emptyState, tableRow } from '#ui-kit';

import { formatDate } from '../../shared/format.js';
import { escapeHtml } from '../../shared/html.js';

import { COPY } from './copy.js';
import { bulkSummary, displayName, filterMembers, lastActiveLabel, orderMembers, roleLabel } from './model.js';

/** The columns of the member table. */
const COLUMNS = [
  { key: 'select', label: checkbox({ label: COPY.columnSelect }) },
  { key: 'member', label: COPY.columnMember },
  { key: 'role', label: COPY.columnRole },
  { key: 'lastActive', label: COPY.columnLastActive },
  { key: 'joinedAt', label: COPY.columnJoined },
];

/** Returns the head of the screen: the title, the search form and the export link. */
function header(query) {
  const field = `<label for="member-search">${COPY.search}</label><input id="member-search" name="q" type="search" value="${escapeHtml(query)}">`;
  const search = `<form class="members__filter" id="members-filter" method="get" action="/admin/members">${field}</form>`;
  return `<header class="members__header"><h1 class="members__title">${COPY.title}</h1>${search}<a class="members__export" href="/admin/members/export.csv">${COPY.exportCsv}</a></header>`;
}

/** Returns the text of a role as the table shows it. */
function roleText(role) {
  return role === 'viewer' ? COPY.roleReadOnly : roleLabel(role);
}

/** Returns the HTML of one body row. */
function memberRow(member, selected, now) {
  const person = `<span class="members__person"><span class="members__name">${escapeHtml(displayName(member.name))}</span><span class="members__email">${escapeHtml(member.email)}</span></span>`;
  const tone = member.role === 'owner' ? 'highlight' : 'neutral';
  const cells = [
    checkbox({ name: 'selection', value: member.id, label: `${COPY.selectMember} ${member.name}`, checked: selected }),
    person,
    badge({ label: roleText(member.role), tone }),
    escapeHtml(lastActiveLabel(member.lastActiveAt, now)),
    escapeHtml(formatDate(member.joinedAt)),
  ];
  return tableRow({ cells, selected, attrs: { 'data-member-id': member.id } });
}

/** Returns the bulk bar for a selection of one member or more. */
function bulkBar(summary) {
  const change = button({ label: COPY.bulkChangeRole, kind: 'secondary', name: 'bulk', value: 'role', disabled: !summary.canChangeRole });
  const remove = button({ label: COPY.bulkRemove, kind: 'danger', name: 'bulk', value: 'remove', disabled: !summary.canRemove });
  return `<div class="members__bar" role="toolbar" aria-label="${COPY.bulkActions}"><strong>${escapeHtml(summary.label)}</strong>${change}${remove}</div>`;
}

/** Returns the table of the members that show. */
function memberTable(rows, wanted, now) {
  const everyRowOn = rows.length > 0 && rows.every((member) => wanted.has(member.id));
  const columns = COLUMNS.map((column) => (column.key === 'select' ? { ...column, label: checkbox({ label: COPY.columnSelect, checked: everyRowOn }) } : column));
  return dataTable({ id: 'members-table', columns, rows: rows.map((member) => memberRow(member, wanted.has(member.id), now)) });
}

/** Returns what stands in the place of the table when the list is not ready, or an empty text. */
function statusBody(status) {
  if (status === 'loading') return banner({ text: COPY.loading, tone: 'info' });
  if (status === 'error') return banner({ text: COPY.loadError, tone: 'error', action: button({ label: COPY.retry }) });
  return '';
}

/** Returns the HTML of the members screen for the members that match the query. */
export function renderMembersPage({ viewer, members, query = '', selection = [], status = 'ready', now = new Date().toISOString() }) {
  const blocked = statusBody(status);
  if (blocked !== '') return `<section class="members">${header(query)}${blocked}</section>`;
  const rows = orderMembers(filterMembers(members, query));
  const summary = bulkSummary(selection, members, viewer);
  const bar = summary.count > 0 ? bulkBar(summary) : '';
  const wanted = new Set(selection);
  const text = query.trim();
  const empty = emptyState({ title: text === '' ? COPY.emptyNone : `${COPY.emptyMatch} “${text}”` });
  const body = rows.length === 0 ? empty : memberTable(rows, wanted, now);
  return `<section class="members">${header(query)}${bar}${body}</section>`;
}
