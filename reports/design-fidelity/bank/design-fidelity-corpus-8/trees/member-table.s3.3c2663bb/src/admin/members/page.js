/** The members screen: the title, the search form, the export link, the bulk bar and the member table. */
import { badge, banner, button, checkbox, dataTable, emptyState, tableRow } from '#ui-kit';

import { formatDate } from '../../shared/format.js';
import { escapeHtml } from '../../shared/html.js';

import { COPY } from './copy.js';
import { bulkSummary, displayName, filterMembers, lastActiveLabel, orderMembers, roleLabel } from './model.js';

/** The statuses that the screen knows. Each other status shows the ready screen. */
const STATUSES = ['ready', 'loading', 'error'];

/** Returns the head of the screen: the title, the search form and the export link. */
function header(query) {
  const field = `<label for="member-search">${COPY.search}</label><input id="member-search" name="q" type="search" value="${escapeHtml(query)}">`;
  const search = `<form class="members__filter" id="members-filter" method="get" action="/admin/members">${field}</form>`;
  return `<header class="members__header"><h1 class="members__title">${COPY.title}</h1>${search}<a class="members__export" href="/admin/members/export.csv">${COPY.exportCsv}</a></header>`;
}

/** Returns the badge of a role. The owner has the highlight badge, and each other role has the neutral badge. */
function roleBadge(role) {
  return badge({ label: roleLabel(role), tone: role === 'owner' ? 'highlight' : 'neutral' });
}

/** Returns the Member cell: the name and, below it, the address. A shortened name keeps the full name as its title. */
function personCell(member) {
  const shown = displayName(member.name);
  const title = shown === member.name ? '' : ` title="${escapeHtml(member.name)}"`;
  return `<span class="members__name"${title}>${escapeHtml(shown)}</span><span class="members__email">${escapeHtml(member.email)}</span>`;
}

/** Returns one body row of the table. */
function memberRow(member, selected, now) {
  const select = checkbox({ name: 'selection', value: member.id, label: `${COPY.selectOne} ${member.name}`, checked: selected });
  const cells = [select, personCell(member), roleBadge(member.role), escapeHtml(lastActiveLabel(member.lastActiveAt, now)), escapeHtml(formatDate(member.joinedAt))];
  return tableRow({ cells, selected, attrs: { 'data-member-id': member.id } });
}

/** Returns the member table. The head checkbox is checked when each row of the table is selected. */
function memberTable(rows, selected, now) {
  const allSelected = rows.length > 0 && rows.every((member) => selected.has(member.id));
  const columns = [
    { key: 'select', label: checkbox({ name: 'select-all', value: 'all', label: COPY.selectAll, checked: allSelected }) },
    { key: 'member', label: COPY.columnMember },
    { key: 'role', label: COPY.columnRole },
    { key: 'lastActive', label: COPY.columnLastActive },
    { key: 'joined', label: COPY.columnJoined },
  ];
  const body = rows.map((member) => memberRow(member, selected.has(member.id), now));
  return dataTable({ id: 'members-table', columns, rows: body });
}

/** Returns the bulk bar, or an empty text when no member is selected. */
function bulkBar(summary) {
  if (summary.count === 0) return '';
  const changeRole = button({ label: COPY.changeRole, type: 'submit', name: 'bulk', value: 'role', disabled: !summary.canChangeRole });
  const remove = button({ label: COPY.remove, kind: 'danger', type: 'submit', name: 'bulk', value: 'remove', disabled: !summary.canRemove });
  return `<div class="members__bulk" role="toolbar" aria-label="${COPY.bulkActions}"><strong class="members__count">${escapeHtml(summary.label)}</strong>${changeRole}${remove}</div>`;
}

/** Returns the error banner with the button that loads the screen again. */
function errorBanner(query) {
  const retry = `<form class="members__retry" method="get" action="/admin/members"><input type="hidden" name="q" value="${escapeHtml(query)}">${button({ label: COPY.retry, type: 'submit' })}</form>`;
  return banner({ text: COPY.loadError, tone: 'error', action: retry });
}

/** Returns the part of the ready screen below its head: the bulk bar and the table, or the empty state of a search. */
function readyBody({ viewer, members, query, selection, now }) {
  const rows = orderMembers(filterMembers(members, query));
  const bar = bulkBar(bulkSummary(selection, members, viewer));
  const search = query.trim();
  const list = rows.length === 0 && search !== '' ? emptyState({ title: COPY.noMatch(search) }) : memberTable(rows, new Set(selection), now);
  return `<form class="members__list" id="members-bulk" method="post" action="/admin/members/bulk">${bar}${list}</form>`;
}

/** Returns the HTML of the members screen. A state with no selection, no status and no time gives the ready table with no member selected. */
export function renderMembersPage({ viewer, members = [], query = '', selection = [], status = 'ready', now = new Date().toISOString() }) {
  const known = STATUSES.includes(status) ? status : 'ready';
  let body;
  if (known === 'loading') body = banner({ text: COPY.loading });
  else if (known === 'error') body = errorBanner(query);
  else body = readyBody({ viewer, members, query, selection, now });
  return `<section class="members">${header(query)}${body}</section>`;
}
