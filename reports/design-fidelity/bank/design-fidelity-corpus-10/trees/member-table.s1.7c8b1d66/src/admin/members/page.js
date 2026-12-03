/** The members screen: the title, the search form, the export link, the bulk bar and the member table. */
import { badge, banner, button, checkbox, dataTable, emptyState, tableRow } from '#ui-kit';
import { formatDate } from '../../shared/format.js';
import { escapeHtml } from '../../shared/html.js';

import { COPY } from './copy.js';
import { bulkSummary, displayName, filterMembers, lastActiveLabel, orderMembers } from './model.js';

/** The columns of the member table. The head cell of the first column holds the select all checkbox. */
const COLUMNS = [
  { key: 'select', label: checkbox({ name: 'all', label: COPY.columnSelect }) },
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

/** Returns the text of the role badge. The lowest role reads Read-only here. */
function badgeLabel(role) {
  const labels = { owner: 'Owner', admin: 'Admin', member: 'Member', viewer: COPY.viewerBadge };
  return labels[role] ?? role;
}

/** Returns one row of the member table. */
function memberRow(member, selected, now) {
  const person = `<span class="members__person"><span class="members__name">${escapeHtml(displayName(member.name))}</span><span class="members__email">${escapeHtml(member.email)}</span></span>`;
  const tone = member.role === 'owner' ? 'highlight' : 'neutral';
  const cells = [
    checkbox({ name: 'select', value: member.id, label: `${COPY.rowSelect} ${member.name}`, checked: selected }),
    person,
    badge({ label: badgeLabel(member.role), tone }),
    escapeHtml(lastActiveLabel(member.lastActiveAt, now)),
    escapeHtml(formatDate(member.joinedAt)),
  ];
  return tableRow({ cells, selected, attrs: { 'data-member-id': member.id } });
}

/** Returns the bulk bar for a selection. */
function bulkBar(summary) {
  const change = button({ label: COPY.bulkChangeRole, name: 'bulk', value: 'role', disabled: !summary.canChangeRole });
  const remove = button({ label: COPY.bulkRemove, kind: 'danger', name: 'bulk', value: 'remove', disabled: !summary.canRemove });
  return `<div class="members__bar" role="toolbar" aria-label="${COPY.bulkLabel}"><strong>${escapeHtml(summary.label)}</strong>${change}${remove}</div>`;
}

/** Returns the HTML of the members screen for the members that match the query. */
export function renderMembersPage({ viewer, members, query = '', selection = [], status = 'ready', now = new Date().toISOString() }) {
  const head = header(query);
  if (status === 'loading') return `<section class="members">${head}${banner({ text: COPY.loading })}</section>`;
  if (status === 'error') {
    const retry = button({ label: COPY.retry, name: 'retry', value: '1' });
    return `<section class="members">${head}${banner({ text: COPY.loadError, tone: 'error', action: retry })}</section>`;
  }
  const trimmed = query.trim();
  const shown = orderMembers(filterMembers(members, query));
  if (shown.length === 0 && (trimmed !== '' || members.length === 0)) {
    const title = trimmed === '' ? COPY.emptyNone : `${COPY.emptyNoMatch} “${trimmed}”`;
    return `<section class="members">${head}${emptyState({ title })}</section>`;
  }
  const chosen = new Set(selection);
  const rows = shown.map((member) => memberRow(member, chosen.has(member.id), now));
  const table = dataTable({ id: 'members-table', columns: COLUMNS, rows });
  const summary = bulkSummary(selection, members, viewer);
  const bar = summary.count > 0 ? bulkBar(summary) : '';
  return `<section class="members">${head}${bar}${table}</section>`;
}
