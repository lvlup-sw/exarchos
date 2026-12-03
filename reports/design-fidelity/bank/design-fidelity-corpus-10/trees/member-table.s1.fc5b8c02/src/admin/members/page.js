/** The members screen: the title, the search form, the export link, the bulk bar and the member table. */
import { badge, banner, button, checkbox, dataTable, emptyState, tableRow } from '#ui-kit';

import { formatDate } from '../../shared/format.js';
import { escapeHtml } from '../../shared/html.js';

import { COPY } from './copy.js';
import { bulkSummary, displayName, filterMembers, lastActiveLabel, orderMembers } from './model.js';

/** The columns of the member table. The label of a column is HTML. */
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

/** Returns the badge of a role. An owner gets the highlight tone and a viewer reads Read-only. */
function roleBadge(role) {
  const labels = { owner: 'Owner', admin: 'Admin', member: 'Member', viewer: COPY.badgeViewer };
  return badge({ label: labels[role] ?? role, tone: role === 'owner' ? 'highlight' : 'neutral' });
}

/** Returns the cell of a member: the name and below it the address. */
function personCell(member) {
  return `<span class="members__name">${escapeHtml(displayName(member.name))}</span><span class="members__email">${escapeHtml(member.email)}</span>`;
}

/** Returns one body row. */
function memberRow(member, selected, now) {
  const box = checkbox({ name: 'member', value: member.id, label: `${COPY.selectMember} ${member.name}`, checked: selected });
  const cells = [box, personCell(member), roleBadge(member.role), escapeHtml(lastActiveLabel(member.lastActiveAt, now)), escapeHtml(formatDate(member.joinedAt))];
  return tableRow({ cells, selected, attrs: { 'data-member-id': member.id } });
}

/** Returns the bulk bar of a selection. */
function bulkBar(summary) {
  const role = button({ label: COPY.bulkChangeRole, name: 'bulk', value: 'role', disabled: !summary.canChangeRole });
  const remove = button({ label: COPY.bulkRemove, kind: 'danger', name: 'bulk', value: 'remove', disabled: !summary.canRemove });
  return `<div class="members__bar" role="toolbar" aria-label="${COPY.bulkLabel}"><strong class="members__selected">${escapeHtml(summary.label)}</strong>${role}${remove}</div>`;
}

/** Returns the table and, above it, the bulk bar when a member is selected. */
function listing(visible, selection, viewer, now) {
  const chosen = new Set(selection);
  const summary = bulkSummary(selection, visible, viewer);
  const all = visible.length > 0 && visible.every((member) => chosen.has(member.id));
  const columns = COLUMNS.map((column) => (column.key === 'select' ? { ...column, label: checkbox({ name: 'all', value: '1', label: COPY.columnSelect, checked: all }) } : column));
  const rows = visible.map((member) => memberRow(member, chosen.has(member.id), now));
  const bar = summary.count > 0 ? bulkBar(summary) : '';
  return `${bar}${dataTable({ id: 'members-table', columns, rows })}`;
}

/** Returns what stands below the head for the state of the list. */
function body({ viewer, members, query, selection, status, now }) {
  if (status === 'loading') return banner({ text: COPY.loading });
  if (status === 'error') return banner({ text: COPY.loadError, tone: 'error', action: button({ label: COPY.retry, name: 'retry', value: '1' }) });
  const visible = orderMembers(filterMembers(members, query));
  if (visible.length === 0) {
    const wanted = query.trim();
    return emptyState({ title: wanted === '' ? COPY.emptyNone : `${COPY.emptyMatch} “${wanted}”` });
  }
  return listing(visible, selection, viewer, now);
}

/** Returns the HTML of the members screen for the members that match the query. */
export function renderMembersPage({ viewer, members, query = '', selection = [], status = 'ready', now }) {
  return `<section class="members">${header(query)}${body({ viewer, members, query, selection, status, now })}</section>`;
}
