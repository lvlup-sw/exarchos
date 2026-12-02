/**
 * The members screen: the head, the bulk bar, the member table and the other states.
 * The row checkboxes and the bulk buttons are in one form. A row checkbox sends `selection` with the member id.
 */
import { badge, banner, button, checkbox, emptyState } from '#ui-kit';

import { formatDate } from '../../shared/format.js';
import { attrs, escapeHtml } from '../../shared/html.js';

import { COPY } from './copy.js';
import { badgeLabel, bulkSummary, displayName, filterMembers, lastActiveLabel, orderMembers } from './model.js';

/** The path that receives the form of the bulk bar. */
const BULK_ACTION = '/admin/members/bulk';

/** Returns the head of the screen: the title, the search form and the export link. */
function header(query) {
  const field = `<label for="member-search">${COPY.search}</label><input id="member-search" name="q" type="search" value="${escapeHtml(query)}">`;
  const search = `<form class="members__filter" id="members-filter" method="get" action="/admin/members">${field}</form>`;
  return `<header class="members__header"><h1 class="members__title">${COPY.title}</h1>${search}<a class="members__export" href="/admin/members/export.csv">${COPY.exportCsv}</a></header>`;
}

/** Returns the bulk bar of a selection with one member or more, and an empty text for an empty selection. */
function bulkBar(summary) {
  if (summary.count === 0) return '';
  const changeRole = button({ label: COPY.changeRole, type: 'submit', name: 'bulk', value: 'role', disabled: !summary.canChangeRole });
  const remove = button({ label: COPY.remove, kind: 'danger', type: 'submit', name: 'bulk', value: 'remove', disabled: !summary.canRemove });
  const label = `<p class="members__bulk-label">${escapeHtml(summary.label)}</p>`;
  return `<div class="members__bulk" role="toolbar" aria-label="${COPY.bulkActions}">${label}${changeRole}${remove}</div>`;
}

/** Returns the Member cell: the name and, below it, the address. A shortened name keeps the full name in its title. */
function memberCell(member) {
  const shown = displayName(member.name);
  const title = shown === member.name ? {} : { title: member.name };
  const name = `<span class="members__name"${attrs(title)}>${escapeHtml(shown)}</span>`;
  return `${name}<span class="members__email">${escapeHtml(member.email)}</span>`;
}

/** Returns one body row of the table. A selected row has `aria-selected="true"` and a checked checkbox. */
function row(member, selected, now) {
  const check = checkbox({ name: 'selection', value: member.id, label: `${COPY.selectOne} ${member.name}`, checked: selected });
  const role = badge({ label: badgeLabel(member.role), tone: member.role === 'owner' ? 'highlight' : 'neutral' });
  const cells = [
    `<td class="members__cell members__cell--select">${check}</td>`,
    `<td class="members__cell members__cell--member">${memberCell(member)}</td>`,
    `<td class="members__cell">${role}</td>`,
    `<td class="members__cell">${escapeHtml(lastActiveLabel(member.lastActiveAt, now))}</td>`,
    `<td class="members__cell members__col-joined">${escapeHtml(formatDate(member.joinedAt))}</td>`,
  ];
  const rowAttrs = { class: selected ? 'members__row members__row--selected' : 'members__row', 'data-member-id': member.id, 'aria-selected': selected ? 'true' : false };
  return `<tr${attrs(rowAttrs)}>${cells.join('')}</tr>`;
}

/** Returns the member table. The head checkbox is checked when each row of the table is selected. */
function table(rows, selected, now) {
  const allChecked = rows.length > 0 && rows.every((member) => selected.has(member.id));
  const heads = [
    `<th class="members__head members__head--select" scope="col">${checkbox({ label: COPY.selectAll, checked: allChecked })}</th>`,
    `<th class="members__head" scope="col">${COPY.columnMember}</th>`,
    `<th class="members__head" scope="col">${COPY.columnRole}</th>`,
    `<th class="members__head" scope="col">${COPY.columnLastActive}</th>`,
    `<th class="members__head members__col-joined" scope="col">${COPY.columnJoined}</th>`,
  ];
  const body = rows.map((member) => row(member, selected.has(member.id), now)).join('');
  return `<table class="members__table" id="members-table"><thead><tr>${heads.join('')}</tr></thead><tbody>${body}</tbody></table>`;
}

/** Returns the hidden fields of the selected members that the search hides, so that the bulk form still sends them. */
function hiddenSelection(members, rows, selected) {
  const shown = new Set(rows.map((member) => member.id));
  return members
    .filter((member) => selected.has(member.id) && !shown.has(member.id))
    .map((member) => `<input type="hidden" name="selection" value="${escapeHtml(member.id)}">`)
    .join('');
}

/** Returns the banner of the loading state or of the error state. "Try again" loads the screen again with the same search. */
function statusBanner(status, query) {
  if (status === 'loading') return banner({ text: COPY.loading });
  const search = query === '' ? '' : `<input type="hidden" name="q" value="${escapeHtml(query)}">`;
  const retry = `<form class="members__retry" method="get" action="/admin/members">${search}${button({ label: COPY.tryAgain, type: 'submit' })}</form>`;
  return banner({ text: COPY.loadError, tone: 'error', action: retry });
}

/** Returns the list part of the ready state: the bulk bar and the table, or the heading of the empty state. */
function list({ viewer, members, query, selection, now }) {
  const selected = new Set(selection);
  const summary = bulkSummary(selection, members, viewer);
  const rows = orderMembers(filterMembers(members, query));
  let content;
  if (rows.length > 0) content = table(rows, selected, now);
  else if (query.trim() === '') content = emptyState({ title: COPY.noMembers });
  else content = emptyState({ title: `${COPY.noMatchStart}${query}${COPY.noMatchEnd}` });
  const fields = hiddenSelection(members, rows, selected);
  return `<form class="members__bulk-form" id="members-bulk" method="post" action="${BULK_ACTION}">${bulkBar(summary)}${fields}${content}</form>`;
}

/**
 * Returns the HTML of the members screen.
 * A state with no `selection`, no `status` and no `now` gives the ready table with no member selected, at the current time.
 */
export function renderMembersPage({ viewer = {}, members = [], query = '', selection = [], status = 'ready', now = new Date().toISOString() }) {
  const body = status === 'loading' || status === 'error' ? statusBanner(status, query) : list({ viewer, members, query, selection, now });
  return `<section class="members">${header(query)}${body}</section>`;
}
