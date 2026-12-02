/** The members screen: the title, the search form, the export link, the bulk bar and the member table with its states. */
import { badge, banner, button, checkbox, dataTable, emptyState, tableRow } from '#ui-kit';

import { formatDate } from '../../shared/format.js';
import { escapeHtml } from '../../shared/html.js';

import { COPY } from './copy.js';
import { badgeLabel, badgeTone, bulkSummary, displayName, filterMembers, lastActiveLabel, orderMembers } from './model.js';

/** Returns the head of the screen: the title, the search form and the export link. */
function header(query) {
  const field = `<label for="member-search">${COPY.search}</label><input id="member-search" name="q" type="search" value="${escapeHtml(query)}">`;
  const search = `<form class="members__filter" id="members-filter" method="get" action="/admin/members">${field}</form>`;
  return `<header class="members__header"><h1 class="members__title">${COPY.title}</h1>${search}<a class="members__export" href="/admin/members/export.csv">${COPY.exportCsv}</a></header>`;
}

/** Returns the columns of the member table, from left to right. The stylesheet hides the column `joined` on a narrow viewport. */
function columns(allSelected) {
  return [
    { key: 'select', label: checkbox({ name: 'select-all', label: COPY.selectAll, checked: allSelected }) },
    { key: 'member', label: COPY.columnMember },
    { key: 'role', label: COPY.columnRole },
    { key: 'lastActive', label: COPY.columnLastActive },
    { key: 'joined', label: COPY.columnJoined },
  ];
}

/** Returns the row of one member. The cells are in the order of the columns. */
function memberRow(member, selected, now) {
  const name = displayName(member.name);
  const cells = [
    checkbox({ name: 'selection', value: member.id, label: `${COPY.selectMember} ${name}`, checked: selected }),
    `<span class="members__name">${escapeHtml(name)}</span><span class="members__email">${escapeHtml(member.email)}</span>`,
    badge({ label: badgeLabel(member.role), tone: badgeTone(member.role) }),
    escapeHtml(lastActiveLabel(member.lastActiveAt, now)),
    escapeHtml(formatDate(member.joinedAt)),
  ];
  return tableRow({ cells, selected, attrs: { 'data-member-id': member.id } });
}

/** Returns the bulk bar of a selection, or an empty text when no member is selected. */
function bulkBar(summary) {
  if (summary.count === 0) return '';
  const changeRole = button({ label: COPY.bulkChangeRole, name: 'bulk', value: 'role', disabled: !summary.canChangeRole });
  const remove = button({ label: COPY.bulkRemove, kind: 'danger', name: 'bulk', value: 'remove', disabled: !summary.canRemove });
  const label = `<p class="members__bulk-label">${escapeHtml(summary.label)}</p>`;
  return `<div class="members__bulk" role="toolbar" aria-label="${escapeHtml(COPY.bulkName)}">${label}${changeRole}${remove}</div>`;
}

/** Returns the empty state. Its heading quotes the text of the search, or tells that the team has no member. */
function emptyList(query) {
  const wanted = query.trim();
  return emptyState({ title: wanted === '' ? COPY.emptyTeam : `${COPY.emptySearch} “${wanted}”` });
}

/** Returns the bulk bar and the table of the members that match the query, or the empty state when no member matches. */
function readyList({ viewer, members, query, selection, now }) {
  const rows = orderMembers(filterMembers(members, query));
  if (rows.length === 0) return emptyList(query);
  const chosen = new Set(selection);
  const summary = bulkSummary(selection, rows, viewer);
  const body = rows.map((member) => memberRow(member, chosen.has(member.id), now));
  const table = dataTable({ id: 'members-table', columns: columns(summary.count === rows.length), rows: body });
  return `${bulkBar(summary)}${table}`;
}

/** Returns what the screen shows below its head: the loading banner, the error banner or the list. */
function content(state) {
  if (state.status === 'loading') return banner({ text: COPY.loading });
  if (state.status === 'error') return banner({ text: COPY.loadError, tone: 'error', action: button({ label: COPY.retry, name: 'retry' }) });
  return readyList(state);
}

/**
 * Returns the HTML of the members screen.
 * A state with no `selection`, no `status` and no `now` gives the ready table at the present time with no member selected.
 */
export function renderMembersPage({ viewer, members, query = '', selection = [], status = 'ready', now = new Date().toISOString() }) {
  return `<section class="members">${header(query)}${content({ viewer, members, query, selection, status, now })}</section>`;
}
