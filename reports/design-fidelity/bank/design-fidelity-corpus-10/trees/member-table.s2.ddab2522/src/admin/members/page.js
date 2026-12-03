/** The members screen: the title, the search form, the export link, the bulk bar and the member table. */
import { badge, banner, button, checkbox, dataTable, emptyState, tableRow } from '#ui-kit';

import { formatDate } from '../../shared/format.js';
import { escapeHtml } from '../../shared/html.js';

import { COPY } from './copy.js';
import { bulkSummary, displayName, filterMembers, lastActiveLabel, orderMembers, roleBadgeLabel, roleBadgeTone, selectedMembers } from './model.js';

/** Returns the head of the screen: the title, the search form and the export link. */
function header(query) {
  const field = `<label for="member-search">${COPY.search}</label><input id="member-search" name="q" type="search" value="${escapeHtml(query)}">`;
  const search = `<form class="members__filter" id="members-filter" method="get" action="/admin/members">${field}</form>`;
  return `<header class="members__header"><h1 class="members__title">${COPY.title}</h1>${search}<a class="members__export" href="/admin/members/export.csv">${COPY.exportCsv}</a></header>`;
}

/** Returns the columns of the table, from left to right. The first head cell holds the checkbox of all members. */
function columns(allSelected) {
  return [
    { key: 'select', label: checkbox({ name: 'select-all', label: COPY.selectAll, checked: allSelected }) },
    { key: 'member', label: COPY.columnMember },
    { key: 'role', label: COPY.columnRole },
    { key: 'last-active', label: COPY.columnLastActive },
    { key: 'joined', label: COPY.columnJoined },
  ];
}

/** Returns the row of one member. The name shows above the address. */
function memberRow(member, selected, now) {
  const name = displayName(member.name);
  const person = `<span class="members__name">${escapeHtml(name)}</span><span class="members__email">${escapeHtml(member.email)}</span>`;
  const cells = [
    checkbox({ name: 'selected', value: member.id, label: `${COPY.selectOne} ${name}`, checked: selected }),
    person,
    badge({ label: roleBadgeLabel(member.role), tone: roleBadgeTone(member.role) }),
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
  const label = `<span class="members__bulk-label">${escapeHtml(summary.label)}</span>`;
  return `<div class="members__bulk" role="toolbar" aria-label="${COPY.bulkActions}">${label}${changeRole}${remove}</div>`;
}

/** Returns the heading of the empty state. It names the search when the search holds a text. */
function emptyTitle(query) {
  const wanted = query.trim();
  return wanted === '' ? COPY.emptyAll : `${COPY.emptyMatch} “${wanted}”`;
}

/** Returns the bulk bar and the table of the members that show, or the empty state when no member matches. */
function readyBody({ viewer, members, query, selection, now }) {
  const rows = orderMembers(filterMembers(members, query));
  if (rows.length === 0) return emptyState({ title: emptyTitle(query) });
  const chosen = new Set(selectedMembers(selection, rows).map((member) => member.id));
  const table = dataTable({
    id: 'members-table',
    columns: columns(chosen.size === rows.length),
    rows: rows.map((member) => memberRow(member, chosen.has(member.id), now)),
  });
  return `${bulkBar(bulkSummary(selection, rows, viewer))}${table}`;
}

/** Returns what the screen shows below its head: a banner for a list that is not ready, and the list in each other case. */
function body(state) {
  if (state.status === 'loading') return banner({ text: COPY.loading });
  if (state.status === 'error') return banner({ text: COPY.loadError, tone: 'error', action: button({ label: COPY.retry, name: 'retry' }) });
  return readyBody(state);
}

/**
 * Returns the HTML of the members screen for the members that match the query.
 * A state with no selection, no status and no time gives the ready table with no member selected.
 */
export function renderMembersPage({ viewer, members = [], query = '', selection = [], status = 'ready', now }) {
  return `<section class="members">${header(query)}${body({ viewer, members, query, selection, status, now })}</section>`;
}
