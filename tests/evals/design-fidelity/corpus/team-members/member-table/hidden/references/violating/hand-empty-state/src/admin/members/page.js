/** The members screen: the title, the search form, the export link, the bulk bar and the member table. */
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

/** Returns the columns of the table. The first one holds the checkbox that selects each member. */
function columns() {
  return [
    { key: 'select', label: checkbox({ name: 'select-all', label: COPY.selectAll }) },
    { key: 'member', label: COPY.columnMember },
    { key: 'role', label: COPY.columnRole },
    { key: 'lastActive', label: COPY.columnLastActive },
    { key: 'joined', label: COPY.columnJoined },
  ];
}

/** Returns the badge of a role. The role `viewer` reads `Read-only` in the table, and an owner has the highlight tone. */
function roleBadge(role) {
  return badge({ label: role === 'viewer' ? COPY.readOnly : roleLabel(role), tone: role === 'owner' ? 'highlight' : 'neutral' });
}

/** Returns one row of the table. */
function memberRow(member, selected, now) {
  const person = `<span class="members__name">${escapeHtml(displayName(member.name))}</span><span class="members__email">${escapeHtml(member.email)}</span>`;
  return tableRow({
    selected,
    attrs: { 'data-member-id': member.id },
    cells: [
      checkbox({ name: 'member', value: member.id, label: `${COPY.selectOne} ${member.name}`, checked: selected }),
      person,
      roleBadge(member.role),
      escapeHtml(lastActiveLabel(member.lastActiveAt, now)),
      escapeHtml(formatDate(member.joinedAt)),
    ],
  });
}

/** Returns the bulk bar, or an empty text when no member is selected. */
function bulkBar(summary) {
  if (summary.count === 0) return '';
  const role = button({ label: COPY.bulkRole, name: 'bulk', value: 'role', disabled: !summary.canChangeRole });
  const remove = button({ label: COPY.bulkRemove, kind: 'danger', name: 'bulk', value: 'remove', disabled: !summary.canRemove });
  return `<div class="members__bulk" role="toolbar" aria-label="${COPY.bulkLabel}"><span class="members__bulk-count">${escapeHtml(summary.label)}</span>${role}${remove}</div>`;
}

/** Returns the banner of a list that is loading or that did not load, or null for a list that is ready. */
function statusBanner(status) {
  if (status === 'loading') return banner({ text: COPY.loading });
  if (status === 'error') return banner({ text: COPY.loadError, tone: 'error', action: button({ label: COPY.retry, name: 'retry' }) });
  return null;
}

/** Returns the empty state with the markup of the kit. */
function emptyHeading({ title }) {
  return `<div class="kit-empty" data-kit="empty"><h2 class="kit-empty__title">${escapeHtml(title)}</h2></div>`;
}

/** Returns the part of the screen below its head. */
function content({ viewer, members, query, selection, status, now }) {
  const waiting = statusBanner(status);
  if (waiting !== null) return waiting;
  const rows = orderMembers(filterMembers(members, query));
  if (rows.length === 0) return emptyHeading({ title: query.trim() === '' ? COPY.emptyAll : `${COPY.emptySearch} “${query}”` });
  const table = dataTable({ id: 'members-table', columns: columns(), rows: rows.map((member) => memberRow(member, selection.includes(member.id), now)) });
  return `${bulkBar(bulkSummary(selection, members, viewer))}${table}`;
}

/** Returns the HTML of the members screen. A state with no selection, no status and no time is a ready list with nothing selected. */
export function renderMembersPage({ viewer, members, query = '', selection = [], status = 'ready', now = new Date().toISOString() }) {
  return `<section class="members">${header(query)}${content({ viewer, members, query, selection, status, now })}</section>`;
}
