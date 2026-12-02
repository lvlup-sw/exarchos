/** The members screen: the head, the bulk bar, the state banners and the member table. */
import { badge, banner, button, checkbox, dataTable, emptyState, tableRow } from '#ui-kit';

import { formatDate } from '../../shared/format.js';
import { escapeHtml } from '../../shared/html.js';

import { COPY } from './copy.js';
import { bulkSummary, displayName, filterMembers, lastActiveLabel, orderMembers, roleLabel } from './model.js';

/** The form that sends the selection and the bulk action. */
const BULK_FORM = 'members-bulk';

/** Returns the head of the screen: the title, the search form and the export link. */
function header(query) {
  const field = `<label for="member-search">${COPY.search}</label><input id="member-search" name="q" type="search" value="${escapeHtml(query)}">`;
  const search = `<form class="members__filter" id="members-filter" method="get" action="/admin/members">${field}</form>`;
  return `<header class="members__header"><h1 class="members__title">${COPY.title}</h1>${search}<a class="members__export" href="/admin/members/export.csv">${COPY.exportCsv}</a></header>`;
}

/** Returns the bulk bar of a selection. The permission package decides which action is available. */
function bulkBar(summary) {
  const changeRole = button({ label: COPY.bulkChangeRole, kind: 'secondary', type: 'submit', name: 'bulk', value: 'role', disabled: !summary.canChangeRole });
  const remove = button({ label: COPY.bulkRemove, kind: 'danger', type: 'submit', name: 'bulk', value: 'remove', disabled: !summary.canRemove });
  const label = `<p class="members__bulk-label">${escapeHtml(summary.label)}</p>`;
  return `<div class="members__bulk" role="toolbar" aria-label="${COPY.bulkActions}">${label}${changeRole}${remove}</div>`;
}

/** Returns the cell of the name and the address of one member. A shortened name keeps the full name as its title. */
function memberCell(member) {
  const shown = displayName(member.name);
  const title = shown === member.name ? '' : ` title="${escapeHtml(member.name)}"`;
  return `<span class="members__name"${title}>${escapeHtml(shown)}</span><span class="members__email">${escapeHtml(member.email)}</span>`;
}

/** Returns one body row of the table. */
function memberRow(member, selected, now) {
  const select = checkbox({ name: 'selection', value: member.id, label: `${COPY.selectOne} ${member.name}`, checked: selected });
  const role = badge({ label: roleLabel(member.role), tone: member.role === 'owner' ? 'highlight' : 'neutral' });
  const cells = [select, memberCell(member), role, escapeHtml(lastActiveLabel(member.lastActiveAt, now)), escapeHtml(formatDate(member.joinedAt))];
  return tableRow({ cells, selected, attrs: { 'data-member-id': member.id } });
}

/** Returns the member table. The head checkbox is checked when each shown member is selected. */
function memberTable(rows, chosen, now) {
  const allChosen = rows.length > 0 && rows.every((member) => chosen.has(member.id));
  const columns = [
    { key: 'select', label: checkbox({ name: 'select-all', value: 'all', label: COPY.selectAll, checked: allChosen }) },
    { key: 'member', label: COPY.columnMember },
    { key: 'role', label: COPY.columnRole },
    { key: 'lastActive', label: COPY.columnLastActive },
    { key: 'joined', label: COPY.columnJoined },
  ];
  const body = rows.map((member) => memberRow(member, chosen.has(member.id), now));
  return dataTable({ id: 'members-table', columns, rows: body, attrs: { 'aria-label': COPY.tableLabel } });
}

/** Returns the hidden fields of the selected members that the search hides, so that the form keeps the complete selection. */
function hiddenSelection(selection, members, rows) {
  const known = new Set(members.map((member) => member.id));
  const shown = new Set(rows.map((member) => member.id));
  return selection
    .filter((id) => known.has(id) && !shown.has(id))
    .map((id) => `<input type="hidden" name="selection" value="${escapeHtml(id)}">`)
    .join('');
}

/** Returns the banner of the loading state or of the error state, or an empty text for the ready state. */
function statusBanner(status) {
  if (status === 'loading') return banner({ text: COPY.loading, tone: 'info' });
  if (status !== 'error') return '';
  const retry = `<form class="members__retry" method="get" action="/admin/members">${button({ label: COPY.retry, kind: 'secondary', type: 'submit' })}</form>`;
  return banner({ text: COPY.loadError, tone: 'error', action: retry });
}

/** Returns the content below the head in the ready state: the bulk bar, and the table or the empty state. */
function readyContent({ viewer, members, query, selection, now }) {
  const rows = orderMembers(filterMembers(members, query));
  const summary = bulkSummary(selection, members, viewer);
  const chosen = new Set(selection);
  const bar = summary.count > 0 ? bulkBar(summary) : '';
  const wanted = query.trim();
  const list = rows.length === 0 && wanted !== '' ? emptyState({ title: `${COPY.noMatchStart}${wanted}${COPY.noMatchEnd}` }) : memberTable(rows, chosen, now);
  return `<form class="members__list" id="${BULK_FORM}" method="post" action="/admin/members/bulk">${bar}${hiddenSelection(selection, members, rows)}${list}</form>`;
}

/** Returns the HTML of the members screen. A state with no selection, no status and no time gives the ready table with nothing selected. */
export function renderMembersPage({ viewer, members, query = '', selection = [], status = 'ready', now = new Date().toISOString() }) {
  const notice = statusBanner(status);
  const content = notice === '' ? readyContent({ viewer, members, query, selection, now }) : notice;
  return `<section class="members">${header(query)}${content}</section>`;
}
