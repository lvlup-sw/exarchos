/** The members screen: the title, the search form, the export link, the bulk bar and the member table. */
import { badge, banner, button, checkbox, dataTable, emptyState, tableRow } from '#ui-kit';

import { formatDate } from '../../shared/format.js';
import { attrs, escapeHtml } from '../../shared/html.js';

import { COPY } from './copy.js';
import { bulkSummary, displayName, filterMembers, lastActiveLabel, orderMembers } from './model.js';

/** The columns of the member table. */
const COLUMNS = [
  { key: 'select', label: '' },
  { key: 'member', label: COPY.columnMember },
  { key: 'role', label: COPY.columnRole },
  { key: 'lastActive', label: COPY.columnLastActive },
  { key: 'joined', label: COPY.columnJoined },
];

/** Returns the head of the screen: the title, the search form and the export link. */
function header(query) {
  const field = `<label for="member-search">${COPY.search}</label><input id="member-search" name="q" type="search" value="${escapeHtml(query)}">`;
  const search = `<form class="members__filter" id="members-filter" method="get" action="/admin/members">${field}</form>`;
  return `<header class="members__header"><h1 class="members__title">${COPY.title}</h1>${search}<a class="members__export" href="/admin/members/export.csv">${COPY.exportCsv}</a></header>`;
}

/** Returns the badge of a role. The owner has the highlight tone and a viewer reads as read-only. */
function roleBadge(role) {
  const labels = { owner: 'Owner', admin: 'Admin', member: 'Member', viewer: COPY.viewerBadge };
  return badge({ label: labels[role] ?? role, tone: role === 'owner' ? 'highlight' : 'neutral' });
}

/** Returns the name and the address of a member. A name that is cut keeps its full text in a title. */
function person(member) {
  const shown = displayName(member.name);
  const title = shown === member.name ? {} : { title: member.name };
  return `<b class="members__name"${attrs(title)}>${escapeHtml(shown)}</b><span class="members__email">${escapeHtml(member.email)}</span>`;
}

/** Returns one body row. */
function memberRow(member, selected, now) {
  const cells = [
    checkbox({ name: 'selection', value: member.id, label: `Select ${member.name}`, checked: selected }),
    person(member),
    roleBadge(member.role),
    escapeHtml(lastActiveLabel(member.lastActiveAt, now)),
    escapeHtml(formatDate(member.joinedAt)),
  ];
  return tableRow({ cells, selected, attrs: { 'data-member-id': member.id } });
}

/** Returns the member table. */
function table(rows, picked, now) {
  const all = rows.length > 0 && rows.every((member) => picked.has(member.id));
  const columns = COLUMNS.map((column) => (column.key === 'select' ? { ...column, label: checkbox({ name: 'selectAll', value: '1', label: COPY.selectAll, checked: all }) } : column));
  return dataTable({ id: 'members-table', columns, rows: rows.map((member) => memberRow(member, picked.has(member.id), now)) });
}

/** Returns the bulk bar for a selection. */
function bulkBar(summary) {
  const change = button({ label: COPY.changeRole, kind: 'secondary', type: 'submit', name: 'bulk', value: 'role', disabled: !summary.canChangeRole });
  const remove = button({ label: COPY.remove, kind: 'danger', type: 'submit', name: 'bulk', value: 'remove', disabled: !summary.canRemove });
  return `<div class="members__bar" role="toolbar" aria-label="${COPY.bulkActions}"><strong class="members__count">${escapeHtml(summary.label)}</strong>${change}${remove}</div>`;
}

/** Returns the error banner with a button that loads the same search again. */
function errorBanner(query) {
  const retry = `<form method="get" action="/admin/members"><input type="hidden" name="q" value="${escapeHtml(query)}">${button({ label: COPY.retry, type: 'submit', name: 'retry', value: '1' })}</form>`;
  return banner({ text: COPY.loadError, tone: 'error', action: retry });
}

/** Returns what shows below the head for a ready list. */
function ready({ viewer, members, query, selection, now }) {
  const rows = orderMembers(filterMembers(members, query));
  const summary = bulkSummary(selection, members, viewer);
  const bar = summary.count > 0 ? bulkBar(summary) : '';
  const search = query.trim();
  if (rows.length === 0) {
    const empty = emptyState({ title: search === '' ? COPY.emptyTitle : `No members match “${search}”` });
    return `<form class="members__bulk" method="post" action="/admin/members/bulk">${bar}${empty}</form>`;
  }
  const picked = new Set(selection);
  return `<form class="members__bulk" method="post" action="/admin/members/bulk">${bar}${table(rows, picked, now)}</form>`;
}

/** Returns the HTML of the members screen. A state with no selection, status or time gives the ready table with nothing selected. */
export function renderMembersPage({ viewer, members, query = '', selection = [], status = 'ready', now = new Date().toISOString() }) {
  let content;
  if (status === 'loading') content = banner({ text: COPY.loading });
  else if (status === 'error') content = errorBanner(query);
  else content = ready({ viewer, members, query, selection, now });
  return `<section class="members">${header(query)}${content}</section>`;
}
