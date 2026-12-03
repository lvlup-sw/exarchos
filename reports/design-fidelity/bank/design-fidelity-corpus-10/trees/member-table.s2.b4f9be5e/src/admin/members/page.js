/** The members screen: the title, the search form, the export link, the bulk bar and the member table. */
import { formatDate } from '../../shared/format.js';
import { escapeHtml } from '../../shared/html.js';
import { banner, badge, button, checkbox, dataTable, emptyState, tableRow } from '#ui-kit';

import { COPY } from './copy.js';
import { bulkSummary, displayName, filterMembers, lastActiveLabel, orderMembers, roleLabel } from './model.js';

/** Returns the head of the screen: the title, the search form and the export link. */
function header(query) {
  const field = `<label for="member-search">${COPY.search}</label><input id="member-search" name="q" type="search" value="${escapeHtml(query)}">`;
  const search = `<form class="members__filter" id="members-filter" method="get" action="/admin/members">${field}</form>`;
  return `<header class="members__header"><h1 class="members__title">${COPY.title}</h1>${search}<a class="members__export" href="/admin/members/export.csv">${COPY.exportCsv}</a></header>`;
}

/** Returns the badge of a role. An owner has the highlight tone. */
function roleBadge(role) {
  return badge({ label: COPY.roleBadges[role] ?? roleLabel(role), tone: role === 'owner' ? 'highlight' : 'neutral' });
}

/** Returns one body row of the table. */
function memberRow(member, selected, now) {
  const person = `<span class="members__name">${escapeHtml(displayName(member.name))}</span><span class="members__email">${escapeHtml(member.email)}</span>`;
  const box = checkbox({ name: 'ids', value: member.id, label: `${COPY.selectMember} ${member.name}`, checked: selected });
  return tableRow({
    cells: [box, person, roleBadge(member.role), escapeHtml(lastActiveLabel(member.lastActiveAt, now)), escapeHtml(formatDate(member.joinedAt))],
    selected,
    attrs: { 'data-member-id': member.id },
  });
}

/** Returns the bulk bar for a summary. */
function bulkBar(summary) {
  const change = button({ label: COPY.changeRole, name: 'bulk', value: 'role', disabled: !summary.canChangeRole });
  const remove = button({ label: COPY.remove, kind: 'danger', name: 'bulk', value: 'remove', disabled: !summary.canRemove });
  return `<div class="members__bar" role="toolbar" aria-label="${COPY.bulkActions}"><strong class="members__count">${escapeHtml(summary.label)}</strong>${change}${remove}</div>`;
}

/** Returns the bulk bar, if any, and the table of the visible members. */
function readyTable({ viewer, members, selection, now }, visible) {
  const chosen = new Set(selection);
  const summary = bulkSummary(selection, members, viewer);
  const all = visible.length > 0 && visible.every((member) => chosen.has(member.id));
  const columns = [
    { key: 'select', label: checkbox({ label: COPY.selectAll, checked: all }) },
    { key: 'member', label: COPY.columnMember },
    { key: 'role', label: COPY.columnRole },
    { key: 'lastActive', label: COPY.columnLastActive },
    { key: 'joined', label: COPY.columnJoined },
  ];
  const rows = visible.map((member) => memberRow(member, chosen.has(member.id), now));
  const bar = summary.count > 0 ? bulkBar(summary) : '';
  return `<form class="members__bulk" method="post" action="/admin/members/bulk">${bar}${dataTable({ id: 'members-table', columns, rows })}</form>`;
}

/** Returns what shows below the head for a state. */
function body(state, query) {
  if (state.status === 'loading') return banner({ text: COPY.loading });
  if (state.status === 'error') return banner({ text: COPY.loadError, tone: 'error', action: button({ label: COPY.retry }) });
  const visible = orderMembers(filterMembers(state.members, query));
  const wanted = query.trim();
  if (visible.length === 0 && wanted !== '') return emptyState({ title: `${COPY.noMatch} “${wanted}”` });
  if (state.members.length === 0) return emptyState({ title: COPY.noMembers });
  return readyTable(state, visible);
}

/** Returns the HTML of the members screen for the members that match the query. */
export function renderMembersPage({ viewer, members, query = '', selection = [], status = 'ready', now }) {
  return `<section class="members">${header(query)}${body({ viewer, members, selection, status, now }, query)}</section>`;
}
