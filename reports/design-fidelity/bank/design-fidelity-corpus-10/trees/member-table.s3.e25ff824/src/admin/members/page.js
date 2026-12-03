/** The members screen: the title, the search form, the export link, the bulk bar and the member table. */
import { badge, banner, button, checkbox, dataTable, emptyState, tableRow } from '#ui-kit';

import { formatDate } from '../../shared/format.js';
import { escapeHtml } from '../../shared/html.js';

import { COPY } from './copy.js';
import { bulkSummary, displayName, filterMembers, lastActiveLabel, orderMembers, tableRoleLabel } from './model.js';

/** Returns the head of the screen: the title, the search form and the export link. */
function header(query) {
  const field = `<label for="member-search">${COPY.search}</label><input id="member-search" name="q" type="search" value="${escapeHtml(query)}">`;
  const search = `<form class="members__filter" id="members-filter" method="get" action="/admin/members">${field}</form>`;
  return `<header class="members__header"><h1 class="members__title">${COPY.title}</h1>${search}<a class="members__export" href="/admin/members/export.csv">${COPY.exportCsv}</a></header>`;
}

/** Returns the bulk bar for a selection. */
function bulkBar(summary) {
  const change = button({ label: COPY.changeRole, name: 'bulk', value: 'role', disabled: !summary.canChangeRole });
  const remove = button({ label: COPY.remove, kind: 'danger', name: 'bulk', value: 'remove', disabled: !summary.canRemove });
  return `<div class="members__bar" role="toolbar" aria-label="${COPY.bulkActions}"><strong>${escapeHtml(summary.label)}</strong>${change}${remove}</div>`;
}

/** Returns one body row of the table. */
function row(member, selected, now) {
  const person = `<span class="members__name">${escapeHtml(displayName(member.name))}</span><span class="members__email">${escapeHtml(member.email)}</span>`;
  const cells = [
    checkbox({ name: 'select', value: member.id, label: `Select ${member.name}`, checked: selected }),
    person,
    badge({ label: tableRoleLabel(member.role), tone: member.role === 'owner' ? 'highlight' : 'neutral' }),
    escapeHtml(lastActiveLabel(member.lastActiveAt, now)),
    escapeHtml(formatDate(member.joinedAt)),
  ];
  return tableRow({ cells, selected, attrs: { 'data-member-id': member.id } });
}

/** Returns the table and, for a selection, the bulk bar above it. */
function listing(rows, selection, viewer, now) {
  const chosen = new Set(selection);
  const summary = bulkSummary(selection, rows, viewer);
  const all = rows.length > 0 && rows.every((member) => chosen.has(member.id));
  const columns = [
    { key: 'select', label: checkbox({ name: 'select-all', label: COPY.selectAll, checked: all }) },
    { key: 'member', label: COPY.columnMember },
    { key: 'role', label: COPY.columnRole },
    { key: 'lastActive', label: COPY.columnLastActive },
    { key: 'joined', label: COPY.columnJoined },
  ];
  const table = dataTable({ id: 'members-table', columns, rows: rows.map((member) => row(member, chosen.has(member.id), now)) });
  const bar = summary.count > 0 ? bulkBar(summary) : '';
  return `<form class="members__list" method="post" action="/admin/members">${bar}${table}</form>`;
}

/** Returns the error banner. Its button sends the same search again. */
function failure(query) {
  const again = `<form method="get" action="/admin/members"><input type="hidden" name="q" value="${escapeHtml(query)}">${button({ label: COPY.tryAgain, type: 'submit' })}</form>`;
  return banner({ text: COPY.loadError, tone: 'error', action: again });
}

/** Returns what stands in the place of the table. */
function content({ viewer, members, query, selection, status, now }) {
  if (status === 'loading') return banner({ text: COPY.loading });
  if (status === 'error') return failure(query);
  const rows = orderMembers(filterMembers(members, query));
  if (rows.length > 0) return listing(rows, selection, viewer, now);
  return emptyState({ title: query.trim() === '' ? COPY.emptyNone : `No members match “${query}”` });
}

/** Returns the HTML of the members screen for the members that match the query. */
export function renderMembersPage({ viewer, members, query = '', selection = [], status = 'ready', now = new Date().toISOString() }) {
  return `<section class="members">${header(query)}${content({ viewer, members, query, selection, status, now })}</section>`;
}
