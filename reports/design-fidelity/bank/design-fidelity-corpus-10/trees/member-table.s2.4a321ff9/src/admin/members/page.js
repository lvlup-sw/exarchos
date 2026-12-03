/** The members screen: the title, the search form, the export link, the bulk bar and the member table. */
import { formatDate } from '../../shared/format.js';
import { escapeHtml } from '../../shared/html.js';
import { badge, banner, button, checkbox, dataTable, emptyState, tableRow } from '#ui-kit';

import { COPY } from './copy.js';
import { bulkSummary, displayName, filterMembers, lastActiveLabel, orderMembers, roleBadgeLabel } from './model.js';

/** The columns of the member table. */
const COLUMNS = [
  { key: 'select', label: checkbox({ label: COPY.selectAll }) },
  { key: 'member', label: COPY.columnMember },
  { key: 'role', label: COPY.columnRole },
  { key: 'lastActive', label: COPY.columnLastActive },
  { key: 'joinedAt', label: COPY.columnJoined },
];

/** Returns the head of the screen: the title, the search form and the export link. */
function header(query) {
  const field = `<label for="member-search">${COPY.search}</label><input id="member-search" name="q" type="search" value="${escapeHtml(query)}">`;
  const search = `<form class="members__filter" id="members-filter" method="get" action="/admin/members">${field}</form>`;
  return `<header class="members__header"><h1 class="members__title">${COPY.title}</h1>${search}<a class="members__export" href="/admin/members/export.csv">${COPY.exportCsv}</a></header>`;
}

/** Returns the bulk bar of a selection, or nothing when no member is selected. */
function bulkBar(summary) {
  if (summary.count === 0) return '';
  const role = button({ label: COPY.changeRole, name: 'bulk', value: 'role', disabled: !summary.canChangeRole });
  const remove = button({ label: COPY.remove, kind: 'danger', name: 'bulk', value: 'remove', disabled: !summary.canRemove });
  return `<div class="members__bar" role="toolbar" aria-label="${COPY.bulkActions}"><strong>${escapeHtml(summary.label)}</strong>${role}${remove}</div>`;
}

/** Returns one body row of the table. */
function memberRow(member, selected, now) {
  const person = `<span class="members__person"><strong>${escapeHtml(displayName(member.name))}</strong><span>${escapeHtml(member.email)}</span></span>`;
  const tone = member.role === 'owner' ? 'highlight' : 'neutral';
  return tableRow({
    selected,
    attrs: { 'data-member-id': member.id },
    cells: [
      checkbox({ name: 'ids', value: member.id, label: `Select ${member.name}`, checked: selected }),
      person,
      badge({ label: roleBadgeLabel(member.role), tone }),
      escapeHtml(lastActiveLabel(member.lastActiveAt, now)),
      escapeHtml(formatDate(member.joinedAt)),
    ],
  });
}

/** Returns what stands below the head: a banner, the empty heading, or the bulk bar and the table. */
function body({ viewer, members, query, selection, status, now }) {
  if (status === 'loading') return banner({ text: COPY.loading });
  if (status === 'error') return banner({ text: COPY.loadError, tone: 'error', action: button({ label: COPY.retry }) });
  const shown = orderMembers(filterMembers(members, query));
  if (shown.length === 0) {
    const wanted = query.trim();
    return emptyState({ title: wanted === '' ? COPY.emptyList : `No members match “${wanted}”` });
  }
  const chosen = new Set(selection);
  const rows = shown.map((member) => memberRow(member, chosen.has(member.id), now));
  return `${bulkBar(bulkSummary(selection, members, viewer))}${dataTable({ id: 'members-table', columns: COLUMNS, rows })}`;
}

/** Returns the HTML of the members screen. A state with no selection, status or now gives the ready table with nothing selected. */
export function renderMembersPage({ viewer = { id: '', role: 'viewer' }, members, query = '', selection = [], status = 'ready', now }) {
  return `<section class="members">${header(query)}${body({ viewer, members, query, selection, status, now })}</section>`;
}
