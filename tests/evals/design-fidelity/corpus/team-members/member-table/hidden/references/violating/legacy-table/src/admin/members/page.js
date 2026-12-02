/** The members screen: the title, the search form, the export link, the bulk bar and the member table. */
import { badge, banner, button, checkbox, emptyState } from '#ui-kit';

import { formatDate } from '../../shared/format.js';
import { escapeHtml } from '../../shared/html.js';
import { renderLegacyTable } from '../../shared/legacy-table.js';

import { COPY } from './copy.js';
import { bulkSummary, displayName, filterMembers, lastActiveLabel, orderMembers, roleLabel } from './model.js';

/** Returns the head of the screen: the title, the search form and the export link. */
function header(query) {
  const field = `<label for="member-search">${COPY.search}</label><input id="member-search" name="q" type="search" value="${escapeHtml(query)}">`;
  const search = `<form class="members__filter" id="members-filter" method="get" action="/admin/members">${field}</form>`;
  return `<header class="members__header"><h1 class="members__title">${COPY.title}</h1>${search}<a class="members__export" href="/admin/members/export.csv">${COPY.exportCsv}</a></header>`;
}

/** Returns the badge of a role. The role `viewer` reads `Read-only` in the table, and an owner has the highlight tone. */
function roleBadge(role) {
  return badge({ label: role === 'viewer' ? COPY.readOnly : roleLabel(role), tone: role === 'owner' ? 'highlight' : 'neutral' });
}

/** Returns the columns of the table. The first one holds the checkbox that selects each member. */
function columns(selection, now) {
  return [
    {
      key: 'select',
      label: checkbox({ name: 'select-all', label: COPY.selectAll }),
      render: (member) => checkbox({ name: 'member', value: member.id, label: `${COPY.selectOne} ${member.name}`, checked: selection.includes(member.id) }),
    },
    {
      key: 'member',
      label: COPY.columnMember,
      render: (member) => `<span class="members__name">${escapeHtml(displayName(member.name))}</span><span class="members__email">${escapeHtml(member.email)}</span>`,
    },
    { key: 'role', label: COPY.columnRole, render: (member) => roleBadge(member.role) },
    { key: 'lastActive', label: COPY.columnLastActive, render: (member) => escapeHtml(lastActiveLabel(member.lastActiveAt, now)) },
    { key: 'joined', label: COPY.columnJoined, render: (member) => escapeHtml(formatDate(member.joinedAt)) },
  ];
}

/** Returns the attributes of one row: the id of the member, and the selected mark for a selected member. */
function rowAttrs(member, selection) {
  return { 'aria-selected': selection.includes(member.id) ? 'true' : false, 'data-member-id': member.id };
}

/** Returns the bulk bar, or an empty text when no member is selected. */
function bulkBar(summary) {
  if (summary.count === 0) return '';
  const role = button({ label: COPY.bulkRole, name: 'bulk', value: 'role', disabled: !summary.canChangeRole });
  const remove = button({ label: COPY.bulkRemove, kind: 'danger', name: 'bulk', value: 'remove', disabled: !summary.canRemove });
  return `<div class="members__bulk" role="toolbar" aria-label="${COPY.bulkLabel}"><span class="members__bulk-count">${escapeHtml(summary.label)}</span>${role}${remove}</div>`;
}

/** Returns the banner of a list that is loading or that did not load, or null for a list that is ready. */
function statusBanner(status) {
  if (status === 'loading') return banner({ text: COPY.loading });
  if (status === 'error') return banner({ text: COPY.loadError, tone: 'error', action: button({ label: COPY.retry, name: 'retry' }) });
  return null;
}

/** Returns the part of the screen below its head. */
function content({ viewer, members, query, selection, status, now }) {
  const waiting = statusBanner(status);
  if (waiting !== null) return waiting;
  const rows = orderMembers(filterMembers(members, query));
  if (rows.length === 0) return emptyState({ title: query.trim() === '' ? COPY.emptyAll : `${COPY.emptySearch} “${query}”` });
  const table = renderLegacyTable({ id: 'members-table', columns: columns(selection, now), rows, rowAttrs: (member) => rowAttrs(member, selection) });
  return `${bulkBar(bulkSummary(selection, members, viewer))}${table}`;
}

/** Returns the HTML of the members screen. A state with no selection, no status and no time is a ready list with nothing selected. */
export function renderMembersPage({ viewer, members, query = '', selection = [], status = 'ready', now = new Date().toISOString() }) {
  return `<section class="members">${header(query)}${content({ viewer, members, query, selection, status, now })}</section>`;
}
