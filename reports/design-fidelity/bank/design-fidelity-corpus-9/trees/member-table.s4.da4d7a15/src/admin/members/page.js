/** The members screen: the head, then the status banner, the empty state or the member table with its bulk bar. */
import { badge, banner, button, checkbox, dataTable, emptyState, tableRow } from '#ui-kit';

import { formatDate } from '../../shared/format.js';
import { escapeHtml } from '../../shared/html.js';

import { COPY } from './copy.js';
import { badgeLabel, bulkSummary, displayName, filterMembers, lastActiveLabel, orderMembers } from './model.js';

/** Returns the head of the screen: the title, the search form and the export link. */
function header(query) {
  const field = `<label for="member-search">${COPY.search}</label><input id="member-search" name="q" type="search" placeholder="${COPY.search}" value="${escapeHtml(query)}">`;
  const search = `<form class="members__filter" id="members-filter" method="get" action="/admin/members">${field}</form>`;
  return `<header class="members__header"><h1 class="members__title">${COPY.title}</h1>${search}<a class="members__export" href="/admin/members/export.csv">${COPY.exportCsv}</a></header>`;
}

/** Returns the status banner of a screen that is loading or that has an error. The retry button submits the search form again. */
function statusBanner(status) {
  if (status === 'loading') return banner({ text: COPY.loading });
  const retry = button({ label: COPY.retry, type: 'submit', attrs: { form: 'members-filter' } });
  return banner({ text: COPY.loadError, tone: 'error', action: retry });
}

/** Returns the bulk bar for the selection, or an empty text when no member is selected. */
function bulkBar(summary) {
  if (summary.count === 0) return '';
  const changeRole = button({ label: COPY.bulkChangeRole, type: 'submit', name: 'bulk', value: 'role', disabled: !summary.canChangeRole });
  const remove = button({ label: COPY.bulkRemove, kind: 'danger', type: 'submit', name: 'bulk', value: 'remove', disabled: !summary.canRemove });
  return `<div class="members__bulk" role="toolbar" aria-label="${COPY.bulkActions}"><p class="members__bulk-label">${escapeHtml(summary.label)}</p>${changeRole}${remove}</div>`;
}

/** Returns the Member cell: the name, shortened when it is long, and the address below it. A shortened name keeps the full name in its title. */
function memberCell(member) {
  const shown = displayName(member.name);
  const title = shown === member.name ? '' : ` title="${escapeHtml(member.name)}"`;
  return `<span class="members__name"${title}>${escapeHtml(shown)}</span><span class="members__email">${escapeHtml(member.email)}</span>`;
}

/** Returns one body row of the table. The checkbox carries the member id and the full name. */
function memberRow(member, selected, now) {
  const cells = [
    checkbox({ name: 'selection', value: member.id, label: COPY.selectMember(member.name), checked: selected }),
    memberCell(member),
    badge({ label: badgeLabel(member.role), tone: member.role === 'owner' ? 'highlight' : 'neutral' }),
    escapeHtml(lastActiveLabel(member.lastActiveAt, now)),
    escapeHtml(formatDate(member.joinedAt)),
  ];
  return tableRow({ cells, selected, attrs: { 'data-member-id': member.id } });
}

/** Returns the member table of the visible members. The head checkbox is checked when each visible member is selected. */
function memberTable(rows, selected, now) {
  const allSelected = rows.every((member) => selected.has(member.id));
  const columns = [
    { key: 'select', label: checkbox({ label: COPY.selectAll, checked: allSelected }) },
    { key: 'member', label: COPY.columnMember },
    { key: 'role', label: COPY.columnRole },
    { key: 'lastActive', label: COPY.columnLastActive },
    { key: 'joined', label: COPY.columnJoined },
  ];
  return dataTable({ id: 'members-table', columns, rows: rows.map((member) => memberRow(member, selected.has(member.id), now)) });
}

/** Returns a hidden field for each selected member that the search hides, so that the form sends the whole selection. */
function hiddenSelection(members, visible, selected) {
  const shown = new Set(visible.map((member) => member.id));
  return members
    .filter((member) => selected.has(member.id) && !shown.has(member.id))
    .map((member) => `<input type="hidden" name="selection" value="${escapeHtml(member.id)}">`)
    .join('');
}

/** Returns the table, or the empty state when the team has no member or the search finds no member. */
function tableOrEmpty(members, visible, query, selected, now) {
  const search = query.trim();
  if (members.length === 0 && search === '') return emptyState({ title: COPY.noMembers });
  if (visible.length === 0) return emptyState({ title: COPY.noMatch(search) });
  return memberTable(visible, selected, now);
}

/** Returns the content below the head of a ready screen: one form that holds the bulk bar and the table. */
function readyContent({ viewer, members, query, selection, now }) {
  const visible = orderMembers(filterMembers(members, query));
  const selected = new Set(selection);
  const summary = bulkSummary(selection, members, viewer);
  const body = `${bulkBar(summary)}${hiddenSelection(members, visible, selected)}${tableOrEmpty(members, visible, query, selected, now)}`;
  return `<form class="members__bulk-form" id="members-bulk" method="post" action="/admin/members/bulk">${body}</form>`;
}

/** Returns the HTML of the members screen. A state with no selection, no status and no time gives the ready table at the server time with no member selected. */
export function renderMembersPage({ viewer = {}, members = [], query = '', selection = [], status = 'ready', now = new Date().toISOString() }) {
  const content = status === 'loading' || status === 'error' ? statusBanner(status) : readyContent({ viewer, members, query, selection, now });
  return `<section class="members">${header(query)}${content}</section>`;
}
