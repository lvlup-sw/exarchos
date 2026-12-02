/** The members screen: the title, the search form, the export link, the bulk bar and the member table. */
import { badge, banner, button, checkbox, dataTable, emptyState, tableRow } from '#ui-kit';

import { formatDate } from '../../shared/format.js';
import { escapeHtml } from '../../shared/html.js';

import { COPY } from './copy.js';
import { badgeLabel, bulkSummary, displayName, filterMembers, lastActiveLabel, orderMembers } from './model.js';

/** The tone of the badge of each role. Each role that is not here has the neutral tone. */
const BADGE_TONES = { owner: 'highlight' };

/** Returns the head of the screen: the title, the search form and the export link. */
function header(query) {
  const field = `<label for="member-search">${COPY.search}</label><input id="member-search" name="q" type="search" value="${escapeHtml(query)}">`;
  const search = `<form class="members__filter" id="members-filter" method="get" action="/admin/members">${field}</form>`;
  return `<header class="members__header"><h1 class="members__title">${COPY.title}</h1>${search}<a class="members__export" href="/admin/members/export.csv">${COPY.exportCsv}</a></header>`;
}

/** Returns the banner of the loading state. */
function loadingBanner() {
  return banner({ text: COPY.loading, tone: 'info' });
}

/** Returns the banner of the error state. Its button loads the screen again with the same query. */
function errorBanner(query) {
  const keep = query === '' ? '' : `<input type="hidden" name="q" value="${escapeHtml(query)}">`;
  const retry = `<form class="members__retry" method="get" action="/admin/members">${keep}${button({ label: COPY.retry, type: 'submit' })}</form>`;
  return banner({ text: COPY.loadError, tone: 'error', action: retry });
}

/** Returns the empty state. An empty list and a search that finds no member have different headings. */
function emptyView(members, query) {
  if (members.length === 0) return emptyState({ title: COPY.noMembers });
  return emptyState({ title: `${COPY.noMatchStart}${query.trim()}${COPY.noMatchEnd}` });
}

/** Returns the bulk bar of the selection, or an empty text when no member is selected. */
function bulkBar(summary) {
  if (summary.count === 0) return '';
  const changeRole = button({ label: COPY.changeRole, type: 'submit', name: 'bulk', value: 'role', disabled: !summary.canChangeRole });
  const remove = button({ label: COPY.remove, kind: 'danger', type: 'submit', name: 'bulk', value: 'remove', disabled: !summary.canRemove });
  return `<div class="members__bulk" role="toolbar" aria-label="${COPY.bulkActions}"><strong class="members__bulk-label">${escapeHtml(summary.label)}</strong>${changeRole}${remove}</div>`;
}

/** Returns the Member cell: the name and, below it, the address. A shortened name keeps its full text in the title. */
function personCell(member) {
  const shown = displayName(member.name);
  const title = shown === member.name ? '' : ` title="${escapeHtml(member.name)}"`;
  return `<span class="members__name"${title}>${escapeHtml(shown)}</span><span class="members__email">${escapeHtml(member.email)}</span>`;
}

/** Returns one body row of the table. */
function memberRow(member, selected, now) {
  const cells = [
    checkbox({ name: 'selected', value: member.id, label: `${COPY.selectMember} ${member.name}`, checked: selected }),
    personCell(member),
    badge({ label: badgeLabel(member.role), tone: BADGE_TONES[member.role] ?? 'neutral' }),
    escapeHtml(lastActiveLabel(member.lastActiveAt, now)),
    escapeHtml(formatDate(member.joinedAt)),
  ];
  return tableRow({ cells, selected, attrs: { 'data-member-id': member.id } });
}

/** Returns the member table. The head checkbox is checked when each shown member is selected. */
function memberTable(rows, wanted, now) {
  const allSelected = rows.length > 0 && rows.every((member) => wanted.has(member.id));
  const columns = [
    { key: 'select', label: checkbox({ label: COPY.selectAll, checked: allSelected }) },
    { key: 'member', label: COPY.columnMember },
    { key: 'role', label: COPY.columnRole },
    { key: 'lastActive', label: COPY.columnLastActive },
    { key: 'joined', label: COPY.columnJoined },
  ];
  return dataTable({ id: 'members-table', columns, rows: rows.map((member) => memberRow(member, wanted.has(member.id), now)) });
}

/** Returns the part of the screen below its head for the status of the state. */
function body({ viewer, members, query, selection, status, now }) {
  if (status === 'loading') return loadingBanner();
  if (status === 'error') return errorBanner(query);
  const rows = orderMembers(filterMembers(members, query));
  if (rows.length === 0) return emptyView(members, query);
  const wanted = new Set(selection);
  const bar = bulkBar(bulkSummary(selection, members, viewer));
  return `<form class="members__bulk-form" id="members-bulk" method="post" action="/admin/members/bulk">${bar}${memberTable(rows, wanted, now)}</form>`;
}

/** Returns the HTML of the members screen. A state with no selection, no status and no time gives the ready table at the current time with no member selected. */
export function renderMembersPage({ viewer, members, query = '', selection = [], status = 'ready', now = new Date().toISOString() }) {
  const content = body({ viewer, members, query, selection, status, now });
  return `<section class="members">${header(query)}${content}</section>`;
}
