/** The members screen: the head, the bulk bar, the member table and the states of the list. */
import { badge, banner, button, checkbox, dataTable, emptyState, tableRow } from '#ui-kit';

import { formatDate } from '../../shared/format.js';
import { escapeHtml } from '../../shared/html.js';

import { COPY } from './copy.js';
import { badgeLabel, badgeTone, bulkSummary, displayName, filterMembers, lastActiveLabel, orderMembers } from './model.js';

/** The path of the screen. The search form and the retry form send to it. */
const PATH = '/admin/members';

/** The path that receives the bulk form. */
const BULK_PATH = '/admin/members/bulk';

/** Returns the head of the screen: the title, the search form and the export link. */
function header(query) {
  const field = `<label for="member-search">${COPY.search}</label><input id="member-search" name="q" type="search" value="${escapeHtml(query)}">`;
  const search = `<form class="members__filter" id="members-filter" method="get" action="${PATH}">${field}</form>`;
  return `<header class="members__header"><h1 class="members__title">${COPY.title}</h1>${search}<a class="members__export" href="/admin/members/export.csv">${COPY.exportCsv}</a></header>`;
}

/** Returns the error banner. Its button sends the search again, so the query stays. */
function errorBanner(query) {
  const keep = query === '' ? '' : `<input type="hidden" name="q" value="${escapeHtml(query)}">`;
  const retry = `<form class="members__retry" method="get" action="${PATH}">${keep}${button({ label: COPY.retry, type: 'submit' })}</form>`;
  return banner({ text: COPY.loadError, tone: 'error', action: retry });
}

/** Returns the bulk bar, or an empty text when no member is selected. */
function bulkBar(summary) {
  if (summary.count === 0) return '';
  const changeRole = button({ label: COPY.bulkChangeRole, type: 'submit', name: 'bulk', value: 'role', disabled: !summary.canChangeRole });
  const remove = button({ label: COPY.bulkRemove, kind: 'danger', type: 'submit', name: 'bulk', value: 'remove', disabled: !summary.canRemove });
  return `<div class="members__bulk" role="toolbar" aria-label="${COPY.bulkActions}"><strong class="members__selection">${escapeHtml(summary.label)}</strong>${changeRole}${remove}</div>`;
}

/** Returns the Member cell: the name and, below it, the email address. A shortened name keeps the full name in its title. */
function memberCell(member) {
  const shown = displayName(member.name);
  const title = shown === member.name ? '' : ` title="${escapeHtml(member.name)}"`;
  return `<span class="members__name"${title}>${escapeHtml(shown)}</span><span class="members__email">${escapeHtml(member.email ?? '')}</span>`;
}

/** Returns one body row of the table. */
function memberRow(member, selected, now) {
  const cells = [
    checkbox({ name: 'selection', value: member.id, label: COPY.selectMember(member.name), checked: selected }),
    memberCell(member),
    badge({ label: badgeLabel(member.role), tone: badgeTone(member.role) }),
    escapeHtml(lastActiveLabel(member.lastActiveAt, now)),
    member.joinedAt ? escapeHtml(formatDate(member.joinedAt)) : '—',
  ];
  return tableRow({ cells, selected, attrs: { 'data-member-id': member.id } });
}

/** Returns the member table. The head checkbox is checked when each row is selected. */
function memberTable(rows, chosen, now) {
  const allSelected = rows.length > 0 && rows.every((member) => chosen.has(member.id));
  const columns = [
    { key: 'select', label: checkbox({ label: COPY.selectAll, checked: allSelected }) },
    { key: 'member', label: COPY.columnMember },
    { key: 'role', label: COPY.columnRole },
    { key: 'last-active', label: COPY.columnLastActive },
    { key: 'joined', label: COPY.columnJoined },
  ];
  const body = rows.map((member) => memberRow(member, chosen.has(member.id), now));
  return dataTable({ id: 'members-table', columns, rows: body });
}

/** Returns the part of the screen below its head for the members and the search. */
function content({ viewer, members, query, selection, now }) {
  const search = query.trim();
  const rows = orderMembers(filterMembers(members, search));
  if (rows.length === 0) return emptyState({ title: search === '' ? COPY.emptyTeam : COPY.emptySearch(search) });
  const summary = bulkSummary(selection, rows, viewer);
  const chosen = new Set(rows.filter((member) => selection.includes(member.id)).map((member) => member.id));
  return `<form class="members__list" id="members-bulk" method="post" action="${BULK_PATH}">${bulkBar(summary)}${memberTable(rows, chosen, now)}</form>`;
}

/** Returns the HTML of the members screen. The loading and error states show only their banner, with no head. A state with no selection, no status and no time gives the ready table with no member selected and the current time. */
export function renderMembersPage({ viewer, members, query = '', selection = [], status = 'ready', now = new Date().toISOString() }) {
  if (status === 'loading') return `<section class="members">${banner({ text: COPY.loading })}</section>`;
  if (status === 'error') return `<section class="members">${errorBanner(query ?? '')}</section>`;
  const body = content({ viewer, members, query: query ?? '', selection: selection ?? [], now });
  return `<section class="members">${header(query ?? '')}${body}</section>`;
}
