/** The members screen: the head, the bulk bar, the state of the list and the member table. */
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

/** Returns the bulk bar, or an empty text when no member is selected. */
function bulkBar(summary) {
  if (summary.count === 0) return '';
  const changeRole = button({ label: COPY.bulkChangeRole, type: 'submit', name: 'bulk', value: 'role', disabled: !summary.canChangeRole, attrs: { form: 'members-bulk' } });
  const remove = button({ label: COPY.bulkRemove, kind: 'danger', type: 'submit', name: 'bulk', value: 'remove', disabled: !summary.canRemove, attrs: { form: 'members-bulk' } });
  return `<div class="members__bulk" role="toolbar" aria-label="${COPY.bulkActions}"><strong class="members__bulk-label">${escapeHtml(summary.label)}</strong>${changeRole}${remove}</div>`;
}

/** Returns the Member cell: the name and, below it, the address. */
function personCell(member) {
  const name = `<span class="members__name" title="${escapeHtml(member.name)}">${escapeHtml(displayName(member.name))}</span>`;
  return `${name}<span class="members__email">${escapeHtml(member.email)}</span>`;
}

/** Returns one body row of the table. */
function memberRow(member, selected, now) {
  const select = checkbox({ name: 'selection', value: member.id, label: `${COPY.selectMember} ${member.name}`, checked: selected });
  const role = badge({ label: roleLabel(member.role), tone: member.role === 'owner' ? 'highlight' : 'neutral' });
  const cells = [select, personCell(member), role, escapeHtml(lastActiveLabel(member.lastActiveAt, now)), escapeHtml(formatDate(member.joinedAt))];
  return tableRow({ cells, selected, attrs: { 'data-member-id': member.id } });
}

/** Returns the member table of the shown members. */
function memberTable(rows, selected, now) {
  const allSelected = rows.length > 0 && rows.every((member) => selected.has(member.id));
  const columns = [
    { key: 'select', label: checkbox({ name: 'select-all', value: 'all', label: COPY.selectAll, checked: allSelected }) },
    { key: 'member', label: COPY.columnMember },
    { key: 'role', label: COPY.columnRole },
    { key: 'last-active', label: COPY.columnLastActive },
    { key: 'joined', label: COPY.columnJoined },
  ];
  const table = dataTable({ id: 'members-table', columns, rows: rows.map((member) => memberRow(member, selected.has(member.id), now)) });
  return `<form class="members__list" id="members-bulk" method="post" action="/admin/members/bulk">${table}</form>`;
}

/** Returns the error banner with its retry form. */
function errorBanner(query) {
  const retry = `<form class="members__retry" method="get" action="/admin/members"><input type="hidden" name="q" value="${escapeHtml(query)}">${button({ label: COPY.retry, type: 'submit' })}</form>`;
  return banner({ text: COPY.loadError, tone: 'error', action: retry });
}

/** Returns what the screen shows below its head and the bulk bar, for each status of the list. */
function body({ status, members, query, selected, now }) {
  if (status === 'loading') return banner({ text: COPY.loading });
  if (status === 'error') return errorBanner(query);
  const rows = orderMembers(filterMembers(members, query));
  if (rows.length === 0 && query.trim() !== '') return emptyState({ title: COPY.noMatch(query.trim()) });
  return memberTable(rows, selected, now);
}

/** Returns the HTML of the members screen. A state with no selection, no status and no time gives the ready table with nothing selected. */
export function renderMembersPage({ viewer, members, query = '', selection = [], status = 'ready', now = new Date().toISOString() }) {
  const summary = bulkSummary(selection, members, viewer);
  const selected = new Set(selection);
  return `<section class="members">${header(query)}${bulkBar(summary)}${body({ status, members, query, selected, now })}</section>`;
}
