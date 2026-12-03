/** The members screen: the title, the search form, the export link, the bulk bar and the member table with its other states. */
import { badge, banner, button, checkbox, dataTable, emptyState, tableRow } from '#ui-kit';

import { formatDate } from '../../shared/format.js';
import { escapeHtml } from '../../shared/html.js';

import { COPY } from './copy.js';
import { bulkSummary, displayName, filterMembers, lastActiveLabel, orderMembers, roleBadgeLabel, roleBadgeTone } from './model.js';

/** Returns the head of the screen: the title, the search form and the export link. */
function header(query) {
  const field = `<label for="member-search">${COPY.search}</label><input id="member-search" name="q" type="search" value="${escapeHtml(query)}">`;
  const search = `<form class="members__filter" id="members-filter" method="get" action="/admin/members">${field}</form>`;
  return `<header class="members__header"><h1 class="members__title">${COPY.title}</h1>${search}<a class="members__export" href="/admin/members/export.csv">${COPY.exportCsv}</a></header>`;
}

/** Returns the bulk bar of a selection, or an empty text when no member is selected. An action that is not available has a disabled button. */
function bulkBar(summary) {
  if (summary.count === 0) return '';
  const changeRole = button({ label: COPY.bulkChangeRole, name: 'bulk', value: 'role', disabled: !summary.canChangeRole });
  const remove = button({ label: COPY.bulkRemove, kind: 'danger', name: 'bulk', value: 'remove', disabled: !summary.canRemove });
  const label = `<strong class="members__bulk-label">${escapeHtml(summary.label)}</strong>`;
  return `<div class="members__bulk" role="toolbar" aria-label="${COPY.bulkActions}">${label}${changeRole}${remove}</div>`;
}

/** Returns the columns of the member table, from left to right. The head of the selection column is checked when each row is selected. */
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
    checkbox({ name: 'member', value: member.id, label: `${COPY.selectMember} ${name}`, checked: selected }),
    `<span class="members__name">${escapeHtml(name)}</span><span class="members__email">${escapeHtml(member.email)}</span>`,
    badge({ label: roleBadgeLabel(member.role), tone: roleBadgeTone(member.role) }),
    escapeHtml(lastActiveLabel(member.lastActiveAt, now)),
    escapeHtml(formatDate(member.joinedAt)),
  ];
  return tableRow({ cells, selected, attrs: { 'data-member-id': member.id } });
}

/** Returns the member table for the members that show, in their order. */
function memberTable(shown, selectedIds, now) {
  const allSelected = shown.every((member) => selectedIds.has(member.id));
  const rows = shown.map((member) => memberRow(member, selectedIds.has(member.id), now));
  return dataTable({ id: 'members-table', columns: columns(allSelected), rows });
}

/** Returns the heading of the empty state. A search that matches no member shows its text. */
function emptyTitle(query) {
  const text = query.trim();
  return text === '' ? COPY.emptyNoMembers : `${COPY.emptyNoMatch} “${text}”`;
}

/** Returns the error banner. Its button sends the search form again, which loads the list again. */
function errorBanner() {
  const retry = button({ label: COPY.retry, type: 'submit', attrs: { form: 'members-filter' } });
  return banner({ text: COPY.loadError, tone: 'error', action: retry });
}

/** Returns what stands below the head and the bulk bar: a banner, the empty state or the table. */
function content({ members, query, selection, status, now }) {
  if (status === 'loading') return banner({ text: COPY.loading });
  if (status === 'error') return errorBanner();
  const shown = orderMembers(filterMembers(members, query));
  if (shown.length === 0) return emptyState({ title: emptyTitle(query) });
  return memberTable(shown, new Set(selection), now);
}

/**
 * Returns the HTML of the members screen.
 * A state with no `selection`, no `status` and no `now` gives the ready table at the current time with no member selected.
 */
export function renderMembersPage({ viewer, members = [], query = '', selection = [], status = 'ready', now = new Date().toISOString() }) {
  const bar = bulkBar(bulkSummary(selection, members, viewer));
  return `<section class="members">${header(query)}${bar}${content({ members, query, selection, status, now })}</section>`;
}
