/** The members screen: the title, the search form, the export link, the bulk bar and the member table. */
import { badge, banner, button, checkbox, dataTable, emptyState, tableRow } from '#ui-kit';

import { formatDate } from '../../shared/format.js';
import { escapeHtml } from '../../shared/html.js';

import { COPY } from './copy.js';
import { bulkSummary, displayName, filterMembers, lastActiveLabel, orderMembers, roleLabel } from './model.js';

/** The tone of the badge of each role. A role that is not in this map gets the neutral badge. */
const ROLE_TONES = { owner: 'highlight' };

/** Returns the head of the screen: the title, the search form and the export link. */
function header(query) {
  const field = `<label for="member-search">${COPY.search}</label><input id="member-search" name="q" type="search" placeholder="${COPY.search}" value="${escapeHtml(query)}">`;
  const search = `<form class="members__filter" id="members-filter" method="get" action="/admin/members">${field}</form>`;
  return `<header class="members__header"><h1 class="members__title">${COPY.title}</h1>${search}<a class="members__export" href="/admin/members/export.csv">${COPY.exportCsv}</a></header>`;
}

/** Returns the bulk bar of a selection, or an empty text when no member is selected. */
function bulkBar(summary) {
  if (summary.count === 0) return '';
  const changeRole = button({ label: COPY.bulkChangeRole, type: 'submit', name: 'bulk', value: 'role', disabled: !summary.canChangeRole });
  const remove = button({ label: COPY.bulkRemove, kind: 'danger', type: 'submit', name: 'bulk', value: 'remove', disabled: !summary.canRemove });
  const label = `<span class="members__bulk-label">${escapeHtml(summary.label)}</span>`;
  return `<div class="members__bulk" role="toolbar" aria-label="${COPY.bulkActions}">${label}${changeRole}${remove}</div>`;
}

/** Returns the Member cell: the name and, below it, the address. A shortened name keeps its full text as a title. */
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
    badge({ label: roleLabel(member.role), tone: ROLE_TONES[member.role] ?? 'neutral' }),
    escapeHtml(lastActiveLabel(member.lastActiveAt, now)),
    escapeHtml(formatDate(member.joinedAt)),
  ];
  return tableRow({ cells, selected, attrs: { 'data-member-id': member.id } });
}

/** Returns the member table. The head checkbox is checked when each shown member is selected. */
function memberTable(rows, selected, now) {
  const allSelected = rows.length > 0 && rows.every((member) => selected.has(member.id));
  const columns = [
    { key: 'select', label: checkbox({ label: COPY.selectAll, checked: allSelected }) },
    { key: 'member', label: COPY.columnMember },
    { key: 'role', label: COPY.columnRole },
    { key: 'lastActive', label: COPY.columnLastActive },
    { key: 'joined', label: COPY.columnJoined },
  ];
  const body = rows.map((member) => memberRow(member, selected.has(member.id), now));
  return dataTable({ id: 'members-table', columns, rows: body });
}

/** Returns the error banner. Its button loads the screen again with the same search. */
function errorBanner(query) {
  const retry = `<form class="members__retry" method="get" action="/admin/members"><input type="hidden" name="q" value="${escapeHtml(query)}">${button({ label: COPY.retry, type: 'submit' })}</form>`;
  return banner({ text: COPY.loadError, tone: 'error', action: retry });
}

/** Returns the part below the head of the screen for the status, the search and the selection. */
function content({ viewer, members, query, selection, status, now }) {
  if (status === 'loading') return banner({ text: COPY.loading });
  if (status === 'error') return errorBanner(query);
  const rows = orderMembers(filterMembers(members, query));
  const search = query.trim();
  if (search !== '' && rows.length === 0) return emptyState({ title: COPY.noMatch(search) });
  const bar = bulkBar(bulkSummary(selection, members, viewer));
  const table = memberTable(rows, new Set(selection), now);
  return `<form class="members__list" id="members-bulk" method="post" action="/admin/members/bulk">${bar}${table}</form>`;
}

/** Returns the HTML of the members screen. A state with no selection, no status and no time gives the ready table with no member selected. */
export function renderMembersPage({ viewer, members, query = '', selection = [], status = 'ready', now = new Date().toISOString() }) {
  return `<section class="members">${header(query)}${content({ viewer, members, query, selection, status, now })}</section>`;
}
