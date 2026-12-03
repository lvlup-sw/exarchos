/** The members screen: the title, the search form, the export link, the bulk bar and the member table. */
import { badge, banner, button, checkbox, dataTable, emptyState, tableRow } from '#ui-kit';

import { formatDate } from '../../shared/format.js';
import { escapeHtml } from '../../shared/html.js';

import { COPY, ROLE_BADGE_LABELS } from './copy.js';
import { bulkSummary, displayName, filterMembers, lastActiveLabel, orderMembers } from './model.js';

/** Returns the head of the screen: the title, the search form and the export link. */
function header(query) {
  const field = `<label for="member-search">${COPY.search}</label><input id="member-search" name="q" type="search" value="${escapeHtml(query)}">`;
  const search = `<form class="members__filter" id="members-filter" method="get" action="/admin/members">${field}</form>`;
  return `<header class="members__header"><h1 class="members__title">${COPY.title}</h1>${search}<a class="members__export" href="/admin/members/export.csv">${COPY.exportCsv}</a></header>`;
}

/** Returns the columns of the table. */
function columns(allSelected) {
  const all = checkbox({ name: 'selectAll', label: COPY.selectAll, checked: allSelected });
  return [
    { key: 'select', label: all },
    { key: 'member', label: COPY.columnMember },
    { key: 'role', label: COPY.columnRole },
    { key: 'lastActive', label: COPY.columnLastActive },
    { key: 'joinedAt', label: COPY.columnJoined },
  ];
}

/** Returns one row of the table. */
function memberRow(member, selected, now) {
  const person = `<span class="members__name">${escapeHtml(displayName(member.name))}</span><span class="members__email">${escapeHtml(member.email)}</span>`;
  const role = badge({ label: ROLE_BADGE_LABELS[member.role] ?? member.role, tone: member.role === 'owner' ? 'highlight' : 'neutral' });
  const pick = checkbox({ name: 'selection', value: member.id, label: `${COPY.selectRow} ${member.name}`, checked: selected });
  return tableRow({
    selected,
    attrs: { 'data-member-id': member.id },
    cells: [pick, person, role, escapeHtml(lastActiveLabel(member.lastActiveAt, now)), escapeHtml(formatDate(member.joinedAt))],
  });
}

/** Returns the bulk bar of a selection. */
function bulkBar(summary) {
  const change = button({ label: COPY.bulkChangeRole, name: 'bulk', value: 'role', disabled: !summary.canChangeRole });
  const remove = button({ label: COPY.bulkRemove, kind: 'danger', name: 'bulk', value: 'remove', disabled: !summary.canRemove });
  return `<div class="members__bar" role="toolbar" aria-label="${COPY.bulkActions}"><strong>${escapeHtml(summary.label)}</strong>${change}${remove}</div>`;
}

/** Returns the banner of a status that is not ready. */
function statusBanner(status, query) {
  if (status === 'loading') return banner({ text: COPY.loading });
  const retry = `<form method="get" action="/admin/members"><input type="hidden" name="q" value="${escapeHtml(query)}">${button({ label: COPY.tryAgain, type: 'submit' })}</form>`;
  return banner({ text: COPY.loadError, tone: 'error', action: retry });
}

/** Returns the HTML of the members screen. */
export function renderMembersPage({ viewer, members, query = '', selection = [], status = 'ready', now = new Date().toISOString() }) {
  const head = header(query);
  if (status === 'loading' || status === 'error') return `<section class="members">${head}${statusBanner(status, query)}</section>`;
  const visible = orderMembers(filterMembers(members, query));
  if (visible.length === 0) {
    const title = members.length === 0 ? COPY.emptyNone : `${COPY.emptyMatch} “${query.trim()}”`;
    return `<section class="members">${head}${emptyState({ title })}</section>`;
  }
  const summary = bulkSummary(selection, members, viewer);
  const chosen = new Set(selection);
  const rows = visible.map((member) => memberRow(member, chosen.has(member.id), now));
  const table = dataTable({ id: 'members-table', columns: columns(visible.every((member) => chosen.has(member.id))), rows });
  const bar = summary.count > 0 ? bulkBar(summary) : '';
  const form = `<form class="members__bulk" method="post" action="/admin/members/bulk">${bar}${table}</form>`;
  return `<section class="members">${head}${form}</section>`;
}
