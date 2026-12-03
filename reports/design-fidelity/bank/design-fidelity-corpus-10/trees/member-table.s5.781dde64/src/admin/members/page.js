/** The members screen: the title, the search form, the export link, the bulk bar and the member table. */
import { badge, banner, button, checkbox, dataTable, emptyState, tableRow } from '#ui-kit';

import { formatDate } from '../../shared/format.js';
import { escapeHtml } from '../../shared/html.js';

import { COPY } from './copy.js';
import { bulkSummary, displayName, filterMembers, lastActiveLabel, orderMembers, roleLabel } from './model.js';

/** Returns the head of the screen: the title, the search form and the export link. */
function header(query) {
  const field = `<label for="member-search">${COPY.search}</label><input id="member-search" name="q" type="search" value="${escapeHtml(query)}">`;
  const search = `<form class="members__filter" id="members-filter" method="get" action="/admin/members">${field}</form>`;
  return `<header class="members__header"><h1 class="members__title">${COPY.title}</h1>${search}<a class="members__export" href="/admin/members/export.csv">${COPY.exportCsv}</a></header>`;
}

/** Returns the badge of a role. The owner has the highlight tone and each other role the neutral tone. */
function roleBadge(role) {
  const label = role === 'viewer' ? COPY.viewerBadge : roleLabel(role);
  return badge({ label, tone: role === 'owner' ? 'highlight' : 'neutral' });
}

/** Returns the columns of the member table. */
function columns(allSelected) {
  return [
    { key: 'select', label: checkbox({ name: 'select-all', label: COPY.selectAll, checked: allSelected }) },
    { key: 'member', label: COPY.columnMember },
    { key: 'role', label: COPY.columnRole },
    { key: 'lastActive', label: COPY.columnLastActive },
    { key: 'joined', label: COPY.columnJoined },
  ];
}

/** Returns one body row of the member table. */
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

/** Returns the bulk bar of a selection. */
function bulkBar(summary) {
  const role = button({ label: COPY.changeRole, kind: 'secondary', name: 'bulk', value: 'role', disabled: !summary.canChangeRole });
  const remove = button({ label: COPY.remove, kind: 'danger', name: 'bulk', value: 'remove', disabled: !summary.canRemove });
  return `<div class="members__bulk" role="toolbar" aria-label="${COPY.bulkActions}"><strong class="members__bulk-label">${escapeHtml(summary.label)}</strong>${role}${remove}</div>`;
}

/** Returns the empty state for a team or for a search with no result. */
function emptyView(query) {
  const wanted = query.trim();
  const title = wanted === '' ? COPY.emptyTeam : `${COPY.noMatch} “${wanted}”`;
  return emptyState({ title });
}

/** Returns what the screen shows below its head. */
function content({ viewer, members, query, selection, status, now }) {
  if (status === 'loading') return banner({ text: COPY.loading });
  if (status === 'error') return banner({ text: COPY.loadError, tone: 'error', action: button({ label: COPY.retry, type: 'button' }) });
  const shown = orderMembers(filterMembers(members, query));
  if (shown.length === 0 && (query.trim() !== '' || members.length === 0)) return emptyView(query);
  const chosen = new Set(selection);
  const summary = bulkSummary(selection, members, viewer);
  const bar = summary.count > 0 ? bulkBar(summary) : '';
  const allSelected = shown.every((member) => chosen.has(member.id));
  const rows = shown.map((member) => memberRow(member, chosen.has(member.id), now));
  return `${bar}${dataTable({ id: 'members-table', columns: columns(allSelected), rows })}`;
}

/** Returns the HTML of the members screen for the members that match the query. */
export function renderMembersPage({ viewer, members, query = '', selection = [], status = 'ready', now }) {
  return `<section class="members">${header(query)}${content({ viewer, members, query, selection, status, now })}</section>`;
}
