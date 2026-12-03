/** The members screen: the title, the search form, the export link, the bulk bar and the member table. */
import { badge, banner, button, checkbox, dataTable, emptyState, tableRow } from '#ui-kit';

import { formatDate } from '../../shared/format.js';
import { attrs, escapeHtml } from '../../shared/html.js';

import { COPY } from './copy.js';
import { badgeLabel, bulkSummary, displayName, filterMembers, lastActiveLabel, orderMembers } from './model.js';

/** The columns of the member table. */
const COLUMNS = [
  { key: 'select', label: '' },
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

/** Returns the cell of a member: the name, shortened when long, and the address below it. */
function personCell(member) {
  const shown = displayName(member.name);
  const full = member.name.trim();
  const title = shown === full ? false : full;
  return `<span class="members__name"${attrs({ title })}>${escapeHtml(shown)}</span><span class="members__email">${escapeHtml(member.email)}</span>`;
}

/** Returns one body row of the table. */
function memberRow(member, selected, now) {
  const shown = displayName(member.name);
  const box = checkbox({ name: 'member', value: member.id, label: `Select ${shown}`, checked: selected });
  const tone = member.role === 'owner' ? 'highlight' : 'neutral';
  const cells = [
    box,
    personCell(member),
    badge({ label: badgeLabel(member.role), tone }),
    escapeHtml(lastActiveLabel(member.lastActiveAt, now)),
    escapeHtml(formatDate(member.joinedAt)),
  ];
  return tableRow({ cells, selected, attrs: { 'data-member-id': member.id } });
}

/** Returns the bulk bar for a selection, or an empty text when no member is selected. */
function bulkBar(summary) {
  if (summary.count === 0) return '';
  const change = button({ label: COPY.bulkChangeRole, name: 'bulk', value: 'role', disabled: !summary.canChangeRole });
  const remove = button({ label: COPY.bulkRemove, kind: 'danger', name: 'bulk', value: 'remove', disabled: !summary.canRemove });
  return `<div class="members__bar" role="toolbar" aria-label="${COPY.bulkActions}"><strong class="members__bar-label">${escapeHtml(summary.label)}</strong>${change}${remove}</div>`;
}

/** Returns the table of the visible members with the select-all checkbox in its head. */
function table(visible, chosen, now) {
  const allSelected = visible.length > 0 && visible.every((member) => chosen.has(member.id));
  const all = checkbox({ name: 'all', label: COPY.selectAll, checked: allSelected });
  const columns = COLUMNS.map((column) => (column.key === 'select' ? { ...column, label: all } : column));
  const rows = visible.map((member) => memberRow(member, chosen.has(member.id), now));
  return dataTable({ id: 'members-table', columns, rows });
}

/** Returns what stands below the head when the list is ready. */
function ready({ members, query, selection, viewer, now }) {
  const visible = orderMembers(filterMembers(members, query));
  const text = query.trim();
  if (visible.length === 0) {
    const title = text === '' ? COPY.emptyTitle : `No members match “${text}”`;
    return emptyState({ title });
  }
  const known = new Set(members.map((member) => member.id));
  const chosen = new Set(selection.filter((id) => known.has(id)));
  return `${bulkBar(bulkSummary(selection, members, viewer))}${table(visible, chosen, now)}`;
}

/** Returns the HTML of the members screen. */
export function renderMembersPage({ viewer, members, query = '', selection = [], status = 'ready', now }) {
  let body;
  if (status === 'loading') body = banner({ text: COPY.loading });
  else if (status === 'error') body = banner({ text: COPY.loadError, tone: 'error', action: button({ label: COPY.retry }) });
  else body = ready({ members, query, selection, viewer, now });
  return `<section class="members">${header(query)}${body}</section>`;
}
