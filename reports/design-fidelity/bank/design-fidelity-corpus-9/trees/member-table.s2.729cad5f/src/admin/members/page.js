/** The members screen: the head, the bulk bar, the member table and the states of loading, error and no match. */
import { badge, banner, button, checkbox, dataTable, emptyState, escapeHtml, tableRow } from '#ui-kit';

import { formatDate } from '../../shared/format.js';

import { COPY } from './copy.js';
import { bulkSummary, displayName, filterMembers, lastActiveLabel, orderMembers, roleLabel } from './model.js';

/** Returns the head of the screen: the title, the search form and the export link. */
function header(query) {
  const field = `<label for="member-search">${COPY.search}</label><input id="member-search" name="q" type="search" placeholder="${COPY.search}" value="${escapeHtml(query)}">`;
  const search = `<form class="members__filter" id="members-filter" method="get" action="/admin/members">${field}</form>`;
  return `<header class="members__header"><h1 class="members__title">${COPY.title}</h1>${search}<a class="members__export" href="/admin/members/export.csv">${COPY.exportCsv}</a></header>`;
}

/** Returns the bulk bar of a selection. The screen shows it only while one member or more is selected. */
function bulkBar(summary) {
  const changeRole = button({ label: COPY.changeRole, type: 'submit', name: 'bulk', value: 'role', disabled: !summary.canChangeRole });
  const remove = button({ label: COPY.remove, kind: 'danger', type: 'submit', name: 'bulk', value: 'remove', disabled: !summary.canRemove });
  return `<div class="members__bulk" role="toolbar" aria-label="${COPY.bulkActions}"><p class="members__bulk-label">${escapeHtml(summary.label)}</p>${changeRole}${remove}</div>`;
}

/** Returns the cell of a member: the name and, below it, the address. A shortened name keeps its full text in the title. */
function personCell(member) {
  const shown = displayName(member.name);
  const title = shown === member.name ? '' : ` title="${escapeHtml(member.name)}"`;
  return `<span class="members__name"${title}>${escapeHtml(shown)}</span><span class="members__email">${escapeHtml(member.email)}</span>`;
}

/** Returns one body row of the member table. */
function memberRow(member, selected, now) {
  const cells = [
    checkbox({ name: 'selection', value: member.id, label: COPY.selectOne(member.name), checked: selected }),
    personCell(member),
    badge({ label: roleLabel(member.role), tone: member.role === 'owner' ? 'highlight' : 'neutral' }),
    escapeHtml(lastActiveLabel(member.lastActiveAt, now)),
    escapeHtml(formatDate(member.joinedAt)),
  ];
  return tableRow({ cells, selected, attrs: { 'data-member-id': member.id } });
}

/** Returns the member table of the shown members. The head checkbox is checked when each shown member is selected. */
function memberTable(rows, selected, now) {
  const allSelected = rows.length > 0 && rows.every((member) => selected.has(member.id));
  const columns = [
    { key: 'select', label: checkbox({ label: COPY.selectAll, checked: allSelected }) },
    { key: 'member', label: COPY.columnMember },
    { key: 'role', label: COPY.columnRole },
    { key: 'lastActive', label: COPY.columnLastActive },
    { key: 'joined', label: COPY.columnJoined },
  ];
  return dataTable({ id: 'members-table', columns, rows: rows.map((member) => memberRow(member, selected.has(member.id), now)) });
}

/** Returns the hidden fields of the selected members that the search hides, so that a bulk action acts on each selected member. */
function hiddenSelection(members, rows, selected) {
  const shown = new Set(rows.map((member) => member.id));
  return members
    .filter((member) => selected.has(member.id) && !shown.has(member.id))
    .map((member) => `<input type="hidden" name="selection" value="${escapeHtml(member.id)}">`)
    .join('');
}

/** Returns the part of a ready list: the bulk bar while a member is selected, then the table or the heading of no match. */
function readyContent({ viewer, members, query, selection, now }) {
  const rows = orderMembers(filterMembers(members, query));
  const selected = new Set(selection);
  const summary = bulkSummary(selection, members, viewer);
  const bar = summary.count > 0 ? bulkBar(summary) : '';
  const wanted = query.trim();
  const list = rows.length === 0 && wanted !== '' ? emptyState({ title: COPY.noMatch(wanted) }) : memberTable(rows, selected, now);
  return `<form class="members__list" id="members-bulk" method="post" action="/admin/members/bulk">${bar}${hiddenSelection(members, rows, selected)}${list}</form>`;
}

/** Returns the error banner with the button that loads the list again. */
function errorBanner(query) {
  const retry = `<form class="members__retry" method="get" action="/admin/members"><input type="hidden" name="q" value="${escapeHtml(query)}">${button({ label: COPY.retry, type: 'submit' })}</form>`;
  return banner({ text: COPY.loadError, tone: 'error', action: retry });
}

/** Returns the part of the screen below its head for the status of the list. An unknown status counts as ready. */
function content(state) {
  if (state.status === 'loading') return banner({ text: COPY.loading });
  if (state.status === 'error') return errorBanner(state.query);
  return readyContent(state);
}

/**
 * Returns the HTML of the members screen. The state holds `viewer`, `members` and `query`, and also `selection`, `status` and `now`.
 * A state with no `selection`, no `status` and no `now` gives the ready table with no member selected, at the current time.
 */
export function renderMembersPage({ viewer, members = [], query = '', selection = [], status = 'ready', now = new Date().toISOString() }) {
  const state = { viewer, members, query, selection, status, now };
  return `<section class="members">${header(query)}${content(state)}</section>`;
}
