/**
 * The members screen: the title, the search form, the export link and the member table.
 * The bulk bar and the table sit in one form. Each row checkbox sends `selection` with the member id.
 * The bulk bar and the select-all box read only the members that the search keeps.
 */
import { badge, banner, button, checkbox, dataTable, emptyState, tableRow } from '#ui-kit';

import { formatDate } from '../../shared/format.js';
import { escapeHtml } from '../../shared/html.js';

import { COPY } from './copy.js';
import { bulkSummary, displayName, filterMembers, isLongName, lastActiveLabel, orderMembers, roleBadge } from './model.js';

/** The path that receives the bulk form. */
const BULK_ACTION = '/admin/members/bulk';

/** Returns the head of the screen: the title, the search form and the export link. */
function header(query) {
  const field = `<label for="member-search">${COPY.search}</label><input id="member-search" name="q" type="search" placeholder="${COPY.search}" value="${escapeHtml(query)}">`;
  const search = `<form class="members__filter" id="members-filter" method="get" action="/admin/members">${field}</form>`;
  return `<header class="members__header"><h1 class="members__title">${COPY.title}</h1>${search}<a class="members__export" href="/admin/members/export.csv">${COPY.exportCsv}</a></header>`;
}

/** Returns the Member cell: the name and, below it, the address. A shortened name keeps the full name in its title. */
function memberCell(member) {
  const title = isLongName(member.name) ? ` title="${escapeHtml(member.name)}"` : '';
  return `<span class="members__name"${title}>${escapeHtml(displayName(member.name))}</span><span class="members__email">${escapeHtml(member.email)}</span>`;
}

/** Returns one body row of the table. */
function memberRow(member, selected, now) {
  const cells = [
    checkbox({ name: 'selection', value: member.id, label: COPY.selectMember(member.name), checked: selected }),
    memberCell(member),
    badge(roleBadge(member.role)),
    escapeHtml(lastActiveLabel(member.lastActiveAt, now)),
    escapeHtml(formatDate(member.joinedAt)),
  ];
  return tableRow({ cells, selected, attrs: { 'data-member-id': member.id } });
}

/** Returns the member table. The select-all box is checked when each member of the table is selected. */
function memberTable(members, selected, now) {
  const allSelected = members.length > 0 && members.every((member) => selected.has(member.id));
  const columns = [
    { key: 'select', label: checkbox({ label: COPY.selectAll, checked: allSelected }) },
    { key: 'member', label: COPY.columnMember },
    { key: 'role', label: COPY.columnRole },
    { key: 'last-active', label: COPY.columnLastActive },
    { key: 'joined', label: COPY.columnJoined },
  ];
  const rows = members.map((member) => memberRow(member, selected.has(member.id), now));
  return dataTable({ id: 'members-table', columns, rows });
}

/** Returns the bulk bar, or an empty text when no member is selected. */
function bulkBar(summary) {
  if (summary.count === 0) return '';
  const changeRole = button({ label: COPY.changeRole, kind: 'secondary', type: 'submit', name: 'bulk', value: 'role', disabled: !summary.canChangeRole });
  const remove = button({ label: COPY.remove, kind: 'danger', type: 'submit', name: 'bulk', value: 'remove', disabled: !summary.canRemove });
  return `<div class="members__bar" role="toolbar" aria-label="${COPY.bulkActions}"><strong class="members__bar-label">${escapeHtml(summary.label)}</strong>${changeRole}${remove}</div>`;
}

/** Returns the error banner. Its button sends the search form again with the same query. */
function errorBanner() {
  const retry = button({ label: COPY.tryAgain, kind: 'secondary', type: 'submit', attrs: { form: 'members-filter' } });
  return banner({ text: COPY.loadError, tone: 'error', action: retry });
}

/** Returns the part of the screen below its head for the status, the members and the query. */
function body({ viewer, members, query, selection, status, now }) {
  if (status === 'loading') return banner({ text: COPY.loading, tone: 'info' });
  if (status === 'error') return errorBanner();
  const wanted = query.trim();
  if (members.length === 0 && wanted === '') return emptyState({ title: COPY.noMembers });
  const visible = orderMembers(filterMembers(members, query));
  if (visible.length === 0) return emptyState({ title: COPY.noMatch(wanted) });
  const summary = bulkSummary(selection, visible, viewer);
  const selected = new Set(visible.filter((member) => selection.includes(member.id)).map((member) => member.id));
  return `<form class="members__bulk" id="members-bulk" method="post" action="${BULK_ACTION}">${bulkBar(summary)}${memberTable(visible, selected, now)}</form>`;
}

/** Returns the HTML of the members screen. A state with no selection, no status and no time gives the ready table with no member selected. */
export function renderMembersPage({ viewer, members, query = '', selection = [], status = 'ready', now = new Date().toISOString() }) {
  return `<section class="members">${header(query)}${body({ viewer, members, query, selection, status, now })}</section>`;
}
