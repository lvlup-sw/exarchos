/** The members screen: the title, the search form, the export link, the bulk bar and the member table. */
import { badge, banner, button, checkbox, dataTable, emptyState, tableRow } from '#ui-kit';

import { formatDate } from '../../shared/format.js';
import { attrs, escapeHtml } from '../../shared/html.js';

import { COPY } from './copy.js';
import { bulkSummary, displayName, filterMembers, lastActiveLabel, orderMembers, roleLabel } from './model.js';

/** Returns the head of the screen: the title, the search form and the export link. */
function header(query) {
  const field = `<label for="member-search">${COPY.search}</label><input id="member-search" name="q" type="search" value="${escapeHtml(query)}">`;
  const search = `<form class="members__filter" id="members-filter" method="get" action="/admin/members">${field}</form>`;
  return `<header class="members__header"><h1 class="members__title">${COPY.title}</h1>${search}<a class="members__export" href="/admin/members/export.csv">${COPY.exportCsv}</a></header>`;
}

/** Returns the badge of a role. The owner badge is the purple one. */
function roleBadge(role) {
  const label = role === 'viewer' ? COPY.viewerBadge : roleLabel(role);
  return badge({ label, tone: role === 'owner' ? 'highlight' : 'neutral' });
}

/** Returns the Member cell: the name and, below it, the address. */
function memberCell(member) {
  const shown = displayName(member.name);
  const title = shown === member.name ? {} : { title: member.name };
  return `<div class="members__person"><span class="members__name"${attrs(title)}>${escapeHtml(shown)}</span><span>${escapeHtml(member.email)}</span></div>`;
}

/** Returns one body row of the table. */
function memberRow(member, selected, now) {
  const box = checkbox({ name: 'member', value: member.id, label: `${COPY.selectMember} ${member.name}`, checked: selected });
  const cells = [box, memberCell(member), roleBadge(member.role), escapeHtml(lastActiveLabel(member.lastActiveAt, now)), escapeHtml(formatDate(member.joinedAt))];
  return tableRow({ cells, selected, attrs: { 'data-member-id': member.id } });
}

/** Returns the member table. The select-all box is checked when each shown member is selected. */
function table(rows, wanted, now) {
  const all = rows.length > 0 && rows.every((member) => wanted.has(member.id));
  const columns = [
    { key: 'select', label: checkbox({ name: 'all', value: 'all', label: COPY.columnSelect, checked: all }) },
    { key: 'member', label: COPY.columnMember },
    { key: 'role', label: COPY.columnRole },
    { key: 'lastActive', label: COPY.columnLastActive },
    { key: 'joined', label: COPY.columnJoined },
  ];
  return dataTable({ id: 'members-table', columns, rows: rows.map((member) => memberRow(member, wanted.has(member.id), now)) });
}

/** Returns the bulk bar for a selection of one member or more, and no text for an empty selection. */
function bulkBar(summary) {
  if (summary.count === 0) return '';
  const change = button({ label: COPY.changeRole, name: 'bulk', value: 'role', disabled: !summary.canChangeRole });
  const remove = button({ label: COPY.remove, kind: 'danger', name: 'bulk', value: 'remove', disabled: !summary.canRemove });
  return `<div class="members__bar" role="toolbar" aria-label="${COPY.bulkActions}"><strong>${escapeHtml(summary.label)}</strong>${change}${remove}</div>`;
}

/** Returns what the screen shows below its head for the state. */
function content({ viewer, members, query, selection, status, now }) {
  if (status === 'loading') return banner({ text: COPY.loading });
  if (status === 'error') return banner({ text: COPY.loadError, tone: 'error', action: button({ label: COPY.tryAgain }) });
  const rows = orderMembers(filterMembers(members, query));
  if (rows.length === 0 && query.trim() !== '') return emptyState({ title: `${COPY.noMatch} “${query}”` });
  if (members.length === 0) return emptyState({ title: COPY.emptyList });
  const bar = bulkBar(bulkSummary(selection, members, viewer));
  return `${bar}${table(rows, new Set(selection), now)}`;
}

/** Returns the HTML of the members screen for the members that match the query. */
export function renderMembersPage({ viewer, members, query = '', selection = [], status = 'ready', now = new Date().toISOString() }) {
  return `<section class="members">${header(query)}${content({ viewer, members, query, selection, status, now })}</section>`;
}
