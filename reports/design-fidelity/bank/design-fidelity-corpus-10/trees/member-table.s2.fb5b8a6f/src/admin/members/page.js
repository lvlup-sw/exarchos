/** The members screen: the title, the search form, the export link, the bulk bar and the member table. */
import { badge, banner, button, checkbox, dataTable, emptyState, tableRow } from '#ui-kit';

import { formatDate } from '../../shared/format.js';
import { escapeHtml } from '../../shared/html.js';

import { COPY } from './copy.js';
import { bulkSummary, displayName, filterMembers, lastActiveLabel, orderMembers, roleLabel } from './model.js';

/** The head cells of the member table. The selection cell is added with the select-all checkbox. */
const COLUMN_KEYS = ['member', 'role', 'lastActive', 'joined'];

/** Returns the text of a role badge. A viewer shows as read-only on this screen. */
function badgeLabel(role) {
  return role === 'viewer' ? COPY.roleViewerBadge : roleLabel(role);
}

/** Returns the head of the screen: the title, the search form and the export link. */
function header(query) {
  const field = `<label for="member-search">${COPY.search}</label><input id="member-search" name="q" type="search" value="${escapeHtml(query)}">`;
  const search = `<form class="members__filter" id="members-filter" method="get" action="/admin/members">${field}</form>`;
  return `<header class="members__header"><h1 class="members__title">${COPY.title}</h1>${search}<a class="members__export" href="/admin/members/export.csv">${COPY.exportCsv}</a></header>`;
}

/** Returns the bulk bar of a selection. */
function bulkBar(summary) {
  const change = button({ label: COPY.bulkChangeRole, name: 'bulk', value: 'role', type: 'submit', disabled: !summary.canChangeRole });
  const remove = button({ label: COPY.bulkRemove, kind: 'danger', name: 'bulk', value: 'remove', type: 'submit', disabled: !summary.canRemove });
  return `<div class="members__bar" role="toolbar" aria-label="${COPY.bulkActions}"><strong class="members__bar-label">${escapeHtml(summary.label)}</strong>${change}${remove}</div>`;
}

/** Returns one body row of the table. */
function memberRow(member, selected, now) {
  const person = `<span class="members__person"><b class="members__name">${escapeHtml(displayName(member.name))}</b><span class="members__email">${escapeHtml(member.email)}</span></span>`;
  const tone = member.role === 'owner' ? 'highlight' : 'neutral';
  return tableRow({
    selected,
    attrs: { 'data-member-id': member.id },
    cells: [
      checkbox({ name: 'selection', value: member.id, label: `${COPY.selectRow} ${member.name}`, checked: selected }),
      person,
      badge({ label: badgeLabel(member.role), tone }),
      escapeHtml(lastActiveLabel(member.lastActiveAt, now)),
      escapeHtml(formatDate(member.joinedAt)),
    ],
  });
}

/** Returns the select-all checkbox. It is checked when each shown row is selected and mixed when some are. */
function selectAll(shown, chosen) {
  const count = shown.filter((member) => chosen.has(member.id)).length;
  const box = checkbox({ label: COPY.selectAll, checked: shown.length > 0 && count === shown.length });
  return count > 0 && count < shown.length ? box.replace('<input ', '<input aria-checked="mixed" ') : box;
}

/** Returns the table of the shown members. */
function memberTable(shown, chosen, now) {
  const labels = [COPY.columnMember, COPY.columnRole, COPY.columnLastActive, COPY.columnJoined];
  const columns = [{ key: 'select', label: selectAll(shown, chosen) }, ...COLUMN_KEYS.map((key, index) => ({ key, label: escapeHtml(labels[index]) }))];
  const rows = shown.map((member) => memberRow(member, chosen.has(member.id), now));
  return dataTable({ id: 'members-table', columns, rows });
}

/** Returns what the screen shows below its head. */
function body({ viewer, members, query, selection, status, now }) {
  if (status === 'loading') return banner({ text: COPY.loading });
  if (status === 'error') return banner({ text: COPY.loadError, tone: 'error', action: button({ label: COPY.retry }) });
  const shown = orderMembers(filterMembers(members, query));
  if (shown.length === 0) {
    const title = query.trim() === '' ? COPY.emptyNone : COPY.emptyMatch(query);
    return emptyState({ title });
  }
  const summary = bulkSummary(selection, members, viewer);
  const bar = summary.count > 0 ? bulkBar(summary) : '';
  const chosen = new Set(selection);
  return `<form class="members__bulk" method="post" action="/admin/members/bulk">${bar}${memberTable(shown, chosen, now)}</form>`;
}

/** Returns the HTML of the members screen for the members that match the query. */
export function renderMembersPage({ viewer, members, query = '', selection = [], status = 'ready', now = new Date().toISOString() }) {
  return `<section class="members">${header(query)}${body({ viewer, members, query, selection, status, now })}</section>`;
}
