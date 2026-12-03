/** The members screen: the title, the search form, the export link, the bulk bar and the member table. */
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

/** Returns the badge of a role. The owner has the highlight tone and the viewer reads as read-only. */
function roleBadge(role) {
  const labels = { owner: 'Owner', admin: 'Admin', member: 'Member', viewer: COPY.viewerBadge };
  return badge({ label: labels[role] ?? role, tone: role === 'owner' ? 'highlight' : 'neutral' });
}

/** Returns the cell of a member with the name and the address. */
function personCell(member) {
  return `<span class="members__name">${escapeHtml(displayName(member.name))}</span><span class="members__email">${escapeHtml(member.email)}</span>`;
}

/** Returns one body row of the table. */
function memberRow(member, selected, now) {
  const box = checkbox({ name: 'selection', value: member.id, label: `Select ${member.name}`, checked: selected });
  const cells = [box, personCell(member), roleBadge(member.role), escapeHtml(lastActiveLabel(member.lastActiveAt, now)), escapeHtml(formatDate(member.joinedAt))];
  return tableRow({ cells, selected, attrs: { 'data-member-id': member.id } });
}

/** Returns the table of the members that match the query. */
function memberTable(rows, selected, now) {
  const everyRowSelected = rows.length > 0 && rows.every((member) => selected.has(member.id));
  const all = checkbox({ label: COPY.columnSelect, checked: everyRowSelected });
  const columns = COLUMNS.map((column) => (column.key === 'select' ? { ...column, label: all } : column));
  return dataTable({ id: 'members-table', columns, rows: rows.map((member) => memberRow(member, selected.has(member.id), now)) });
}

/** Returns the bulk bar of the selection. The bar is empty when no member is selected. */
function bulkBar(summary) {
  if (summary.count === 0) return '';
  const change = button({ label: COPY.bulkChangeRole, name: 'bulk', value: 'role', disabled: !summary.canChangeRole });
  const remove = button({ label: COPY.bulkRemove, kind: 'danger', name: 'bulk', value: 'remove', disabled: !summary.canRemove });
  return `<div class="members__bar" role="toolbar" aria-label="${COPY.bulkLabel}"><strong class="members__count">${escapeHtml(summary.label)}</strong>${change}${remove}</div>`;
}

/** Returns the part of the screen below the head for the state. */
function body({ viewer, members, query, selection, status, now }) {
  if (status === 'loading') return banner({ text: COPY.loading });
  if (status === 'error') return banner({ text: COPY.loadError, tone: 'error', action: button({ label: COPY.tryAgain }) });
  const rows = orderMembers(filterMembers(members, query));
  if (rows.length === 0) {
    const wanted = query.trim();
    return emptyState({ title: wanted === '' ? COPY.emptyYet : `${COPY.emptyMatch} “${wanted}”` });
  }
  const bar = bulkBar(bulkSummary(selection, members, viewer));
  return `${bar}${memberTable(rows, new Set(selection), now)}`;
}

/** Returns the HTML of the members screen. A state with no selection, status or time gives the ready table. */
export function renderMembersPage({ viewer, members, query = '', selection = [], status = 'ready', now }) {
  return `<section class="members">${header(query)}${body({ viewer, members, query, selection, status, now })}</section>`;
}
