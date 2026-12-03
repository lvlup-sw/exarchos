/** The members screen: the title, the search form, the export link and the member table. */
import { formatDate } from '../../shared/format.js';
import { escapeHtml } from '../../shared/html.js';
import { badge, banner, button, checkbox, dataTable, emptyState, tableRow } from '#ui-kit';

import { COPY } from './copy.js';
import { bulkSummary, displayName, filterMembers, lastActiveLabel, orderMembers, roleLabel } from './model.js';

/** Returns the head of the screen: the title, the search form and the export link. */
function header(query) {
  const field = `<label for="member-search">${COPY.search}</label><input id="member-search" name="q" type="search" value="${escapeHtml(query)}">`;
  const search = `<form class="members__filter" id="members-filter" method="get" action="/admin/members">${field}</form>`;
  return `<header class="members__header"><h1 class="members__title">${COPY.title}</h1>${search}<a class="members__export" href="/admin/members/export.csv">${COPY.exportCsv}</a></header>`;
}

/** Returns the role badge of a member. An owner has the purple badge. */
function roleBadge(role) {
  return badge({ label: COPY.roleLabels[role] ?? roleLabel(role), tone: role === 'owner' ? 'highlight' : 'neutral' });
}

/** Returns the bulk bar of a selection. */
function bulkBar(summary) {
  const change = button({ label: COPY.changeRole, name: 'bulk', value: 'role', disabled: !summary.canChangeRole });
  const remove = button({ label: COPY.remove, kind: 'danger', name: 'bulk', value: 'remove', disabled: !summary.canRemove });
  return `<div class="members__bulk" role="toolbar" aria-label="${COPY.bulkActions}"><strong class="members__bulk-label">${escapeHtml(summary.label)}</strong>${change}${remove}</div>`;
}

/** Returns the table of the shown members, with the ids of the selected ones. */
function memberTable(rows, selected) {
  const allOn = rows.length > 0 && rows.every((member) => selected.has(member.id));
  const head = checkbox({ name: 'all', value: 'all', label: COPY.columnSelectAll, checked: allOn });
  const columns = [
    { key: 'select', label: head },
    { key: 'member', label: COPY.columnMember },
    { key: 'role', label: COPY.columnRole },
    { key: 'lastActive', label: COPY.columnLastActive },
    { key: 'joined', label: COPY.columnJoined },
  ];
  const body = rows.map((member) => {
    const on = selected.has(member.id);
    const pick = checkbox({ name: 'member', value: member.id, label: `${COPY.selectMember} ${member.name}`, checked: on });
    const person = `<span class="members__person"><b class="members__name">${escapeHtml(displayName(member.name))}</b><span class="members__email">${escapeHtml(member.email)}</span></span>`;
    return { member, on, pick, person };
  });
  return { columns, body };
}

/** Returns the HTML of the members screen for the members that match the query. */
export function renderMembersPage({ viewer, members, query = '', selection = [], status = 'ready', now = new Date().toISOString() }) {
  const head = header(query);
  if (status === 'loading') return `<section class="members">${head}${banner({ text: COPY.loading })}</section>`;
  if (status === 'error') {
    const retry = button({ label: COPY.retry });
    return `<section class="members">${head}${banner({ text: COPY.loadError, tone: 'error', action: retry })}</section>`;
  }
  const trimmed = query.trim();
  const shown = filterMembers(members, query);
  if (shown.length === 0) {
    const title = trimmed === '' ? COPY.noneYet : `${COPY.noMatch} “${trimmed}”`;
    return `<section class="members">${head}${emptyState({ title })}</section>`;
  }
  const rows = orderMembers(shown);
  const summary = bulkSummary(selection, rows, viewer ?? {});
  const picked = new Set(selection.filter((id) => rows.some((member) => member.id === id)));
  const { columns, body } = memberTable(rows, picked);
  const html = body.map(({ member, on, pick, person }) =>
    tableRow({
      selected: on,
      attrs: { 'data-member-id': member.id },
      cells: [pick, person, roleBadge(member.role), escapeHtml(lastActiveLabel(member.lastActiveAt, now)), escapeHtml(formatDate(member.joinedAt))],
    }),
  );
  const bar = summary.count > 0 ? bulkBar(summary) : '';
  return `<section class="members">${head}${bar}${dataTable({ id: 'members-table', columns, rows: html })}</section>`;
}
