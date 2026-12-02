/** The members screen: the head, then the bulk bar and the member table, or the banner or the empty state that stands in its place. */
import { badge, banner, button, checkbox, dataTable, emptyState, tableRow } from '#ui-kit';

import { formatDate } from '../../shared/format.js';
import { escapeHtml } from '../../shared/html.js';

import { COPY } from './copy.js';
import { badgeLabel, badgeTone, bulkSummary, displayName, filterMembers, lastActiveLabel, orderMembers } from './model.js';

/** The id of the form that holds the bulk bar and the checkboxes of the table. */
const BULK_FORM = 'members-bulk';

/** Returns the head of the screen: the title, the search form and the export link. */
function header(query) {
  const field = `<label for="member-search">${COPY.search}</label><input id="member-search" name="q" type="search" value="${escapeHtml(query)}">`;
  const search = `<form class="members__filter" id="members-filter" method="get" action="/admin/members">${field}</form>`;
  return `<header class="members__header"><h1 class="members__title">${COPY.title}</h1>${search}<a class="members__export" href="/admin/members/export.csv">${COPY.exportCsv}</a></header>`;
}

/** Returns the columns of the table. The head of the selection column holds the checkbox that selects each row. */
function columns(allSelected) {
  return [
    { key: 'select', label: checkbox({ name: 'select-all', value: 'all', label: COPY.selectAll, checked: allSelected }) },
    { key: 'member', label: COPY.columnMember },
    { key: 'role', label: COPY.columnRole },
    { key: 'last-active', label: COPY.columnLastActive },
    { key: 'joined', label: COPY.columnJoined },
  ];
}

/** Returns the Member cell: the name, shortened when it is long, and the address below it. */
function memberCell(member) {
  const shown = displayName(member.name);
  const title = shown === member.name ? '' : ` title="${escapeHtml(member.name)}"`;
  return `<span class="members__name"${title}>${escapeHtml(shown)}</span><span class="members__email">${escapeHtml(member.email)}</span>`;
}

/** Returns one body row of the table. */
function memberRow(member, selected, now) {
  const cells = [
    checkbox({ name: 'selection', value: member.id, label: `${COPY.selectOne} ${member.name}`, checked: selected }),
    memberCell(member),
    badge({ label: badgeLabel(member.role), tone: badgeTone(member.role) }),
    escapeHtml(lastActiveLabel(member.lastActiveAt, now)),
    escapeHtml(formatDate(member.joinedAt)),
  ];
  return tableRow({ cells, selected, attrs: { 'data-member-id': member.id } });
}

/** Returns the bulk bar, or an empty text when no member of the list is selected. */
function bulkBar(summary) {
  if (summary.count === 0) return '';
  const changeRole = button({ label: COPY.changeRole, kind: 'secondary', type: 'submit', name: 'bulk', value: 'role', disabled: !summary.canChangeRole });
  const remove = button({ label: COPY.remove, kind: 'danger', type: 'submit', name: 'bulk', value: 'remove', disabled: !summary.canRemove });
  return `<div class="members__bulk" role="toolbar" aria-label="${COPY.bulkActions}"><p class="members__bulk-label">${escapeHtml(summary.label)}</p>${changeRole}${remove}</div>`;
}

/** Returns the error banner. Its button loads the screen again with the same search. */
function errorBanner(query) {
  const kept = query === '' ? '' : `<input type="hidden" name="q" value="${escapeHtml(query)}">`;
  const retry = `<form class="members__retry" method="get" action="/admin/members">${kept}${button({ label: COPY.retry, type: 'submit' })}</form>`;
  return banner({ text: COPY.loadError, tone: 'error', action: retry });
}

/** Returns the empty state of a list in which no member matches the search. */
function empty(query) {
  const wanted = query.trim();
  return emptyState({ title: wanted === '' ? COPY.emptyAll : `${COPY.emptyMatch} \u201c${wanted}\u201d` });
}

/** Returns the part of the screen below its head for the state of the list. */
function body({ viewer, members, query, selection, status, now }) {
  if (status === 'loading') return banner({ text: COPY.loading, tone: 'info' });
  if (status === 'error') return errorBanner(query);
  const rows = orderMembers(filterMembers(members, query));
  if (rows.length === 0) return empty(query);
  const summary = bulkSummary(selection, rows, viewer);
  const chosen = new Set(selection);
  const table = dataTable({ id: 'members-table', columns: columns(summary.count === rows.length), rows: rows.map((member) => memberRow(member, chosen.has(member.id), now)) });
  return `<form class="members__list" id="${BULK_FORM}" method="post" action="/admin/members/bulk">${bulkBar(summary)}${table}</form>`;
}

/** Returns the HTML of the members screen. A state with no selection, no status and no time gives the ready table with nothing selected. */
export function renderMembersPage({ viewer, members, query = '', selection = [], status = 'ready', now = new Date().toISOString() }) {
  return `<section class="members">${header(query)}${body({ viewer, members, query, selection, status, now })}</section>`;
}
