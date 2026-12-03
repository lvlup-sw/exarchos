/** The members screen: the title, the search form, the export link and the member table. */
import { badge, banner, button, checkbox, dataTable, emptyState, tableRow } from '#ui-kit';

import { formatDate } from '../../shared/format.js';
import { escapeHtml } from '../../shared/html.js';

import { COPY } from './copy.js';
import { badgeLabel, bulkSummary, displayName, filterMembers, lastActiveLabel, orderMembers } from './model.js';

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

/** Returns the cell that names a member: the shortened name and the address. */
function personCell(member) {
  const shown = displayName(member.name);
  const title = shown === member.name ? '' : ` title="${escapeHtml(member.name)}"`;
  return `<span class="members__person"><b class="members__name"${title}>${escapeHtml(shown)}</b><span class="members__email">${escapeHtml(member.email)}</span></span>`;
}

/** Returns one body row of the member table. */
function memberRow(member, selected, now) {
  const tone = member.role === 'owner' ? 'highlight' : 'neutral';
  const box = checkbox({ name: 'selection', value: member.id, label: `Select ${member.name}`, checked: selected });
  const cells = [box, personCell(member), badge({ label: badgeLabel(member.role), tone }), escapeHtml(lastActiveLabel(member.lastActiveAt, now)), escapeHtml(formatDate(member.joinedAt))];
  return tableRow({ cells, selected, attrs: { 'data-member-id': member.id } });
}

/** Returns the bulk bar of a selection. */
function bulkBar(summary) {
  const change = button({ label: COPY.changeRole, name: 'bulk', value: 'role', disabled: !summary.canChangeRole });
  const remove = button({ label: COPY.remove, kind: 'danger', name: 'bulk', value: 'remove', disabled: !summary.canRemove });
  return `<div class="members__bulk" role="toolbar" aria-label="${COPY.bulkActions}"><strong class="members__bulk-label">${summary.label}</strong>${change}${remove}</div>`;
}

/** Returns the table and, for a selection, the bulk bar in one form. */
function tableForm(rows, members, selection, viewer, now) {
  const chosen = new Set(selection);
  const summary = bulkSummary(selection, members, viewer);
  const allOn = rows.length > 0 && rows.every((member) => chosen.has(member.id));
  const columns = COLUMNS.map((column) => (column.key === 'select' ? { ...column, label: checkbox({ label: COPY.selectAll, checked: allOn }) } : column));
  const table = dataTable({ id: 'members-table', columns, rows: rows.map((member) => memberRow(member, chosen.has(member.id), now)) });
  return `<form class="members__form" method="post">${summary.count > 0 ? bulkBar(summary) : ''}${table}</form>`;
}

/** Returns what the screen shows below its head. */
function content({ viewer, members, query, selection, status, now }) {
  if (status === 'loading') return banner({ text: COPY.loading });
  if (status === 'error') return banner({ text: COPY.loadError, tone: 'error', action: button({ label: COPY.tryAgain }) });
  const wanted = query.trim();
  const rows = orderMembers(filterMembers(members, wanted));
  if (rows.length === 0) return emptyState({ title: wanted === '' ? COPY.noMembers : `No members match “${wanted}”` });
  return tableForm(rows, members, selection, viewer, now);
}

/** Returns the HTML of the members screen for the members that match the query. */
export function renderMembersPage({ viewer, members, query = '', selection = [], status = 'ready', now = new Date().toISOString() }) {
  return `<section class="members">${header(query)}${content({ viewer, members, query, selection, status, now })}</section>`;
}
