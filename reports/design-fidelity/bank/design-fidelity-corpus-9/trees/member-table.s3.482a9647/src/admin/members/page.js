/** The members screen: the title, the search form, the export link, the bulk bar and the member table. */
import { badge, banner, button, checkbox, dataTable, emptyState, tableRow } from '#ui-kit';

import { formatDate } from '../../shared/format.js';
import { escapeHtml } from '../../shared/html.js';

import { COPY } from './copy.js';
import { badgeLabel, bulkSummary, displayName, filterMembers, lastActiveLabel, orderMembers } from './model.js';

/** Returns the head of the screen: the title, the search form and the export link. */
function header(query) {
  const field = `<label for="member-search">${COPY.search}</label><input id="member-search" name="q" type="search" value="${escapeHtml(query)}">`;
  const search = `<form class="members__filter" id="members-filter" method="get" action="/admin/members">${field}</form>`;
  return `<header class="members__header"><h1 class="members__title">${COPY.title}</h1>${search}<a class="members__export" href="/admin/members/export.csv">${COPY.exportCsv}</a></header>`;
}

/** Returns the bulk bar of a selection. */
function bulkBar(summary) {
  const change = button({ label: COPY.changeRole, name: 'bulk', value: 'role', disabled: !summary.canChangeRole });
  const remove = button({ label: COPY.remove, kind: 'danger', name: 'bulk', value: 'remove', disabled: !summary.canRemove });
  return `<div class="members__bulk" role="toolbar" aria-label="${COPY.bulkActions}"><strong class="members__bulk-label">${escapeHtml(summary.label)}</strong>${change}${remove}</div>`;
}

/** Returns the Member cell: the name and, below it, the address. */
function personCell(member) {
  return `<span class="members__person"><strong class="members__name">${escapeHtml(displayName(member.name))}</strong><span class="members__email">${escapeHtml(member.email)}</span></span>`;
}

/** Returns the role badge of a member. An owner has the highlight tone. */
function roleBadge(member) {
  return badge({ label: badgeLabel(member.role), tone: member.role === 'owner' ? 'highlight' : 'neutral' });
}

/** Returns the table of the ordered members, with the selected ones marked. */
function memberTable(members, selected, now) {
  const columns = [
    { key: 'select', label: checkbox({ name: 'all', value: 'all', label: COPY.columnSelect, checked: members.length > 0 && members.every((member) => selected.has(member.id)) }) },
    { key: 'member', label: COPY.columnMember },
    { key: 'role', label: COPY.columnRole },
    { key: 'lastActive', label: COPY.columnLastActive },
    { key: 'joined', label: COPY.columnJoined },
  ];
  const rows = members.map((member) => {
    const on = selected.has(member.id);
    const cells = [
      checkbox({ name: 'selection', value: member.id, label: `${COPY.selectMember} ${member.name}`, checked: on }),
      personCell(member),
      roleBadge(member),
      escapeHtml(lastActiveLabel(member.lastActiveAt, now)),
      escapeHtml(formatDate(member.joinedAt)),
    ];
    return tableRow({ cells, selected: on, attrs: { 'data-member-id': member.id } });
  });
  return dataTable({ id: 'members-table', columns, rows });
}

/** Returns what stands below the head: a banner, the empty state or the bar and the table. */
function body({ viewer, members, query, selection, status, now }) {
  if (status === 'loading') return banner({ text: COPY.loading });
  if (status === 'error') return banner({ text: COPY.loadError, tone: 'error', action: button({ label: COPY.retry }) });
  const shown = orderMembers(filterMembers(members, query));
  if (shown.length === 0) {
    const text = query.trim();
    return emptyState({ title: text === '' ? COPY.emptyNone : `No members match “${text}”` });
  }
  const summary = bulkSummary(selection, shown, viewer);
  const bar = summary.count > 0 ? bulkBar(summary) : '';
  return `${bar}${memberTable(shown, new Set(selection), now)}`;
}

/** Returns the HTML of the members screen for the members that match the query. */
export function renderMembersPage({ viewer, members, query = '', selection = [], status = 'ready', now = new Date().toISOString() }) {
  return `<section class="members">${header(query)}${body({ viewer, members, query, selection, status, now })}</section>`;
}
