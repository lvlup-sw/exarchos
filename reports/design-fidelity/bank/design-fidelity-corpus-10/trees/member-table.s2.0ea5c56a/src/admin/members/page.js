/** The members screen: the title, the search form, the export link, the bulk bar and the member table. */
import { badge, banner, button, checkbox, dataTable, emptyState, tableRow } from '#ui-kit';

import { formatDate } from '../../shared/format.js';
import { attrs, escapeHtml } from '../../shared/html.js';

import { COPY } from './copy.js';
import { ROLES } from '#permissions';

import { bulkSummary, displayName, filterMembers, filterByRole, lastActiveLabel, orderMembers, roleLabel } from './model.js';

/** Returns the name of a role as the badge shows it. */
function badgeLabel(role) {
  return COPY.roleBadges[role] ?? roleLabel(role);
}

/** Returns the address of the screen with a search and a role filter. */
function filterHref(query, role) {
  const params = new URLSearchParams();
  if (query !== '') params.set('q', query);
  if (role !== '') params.set('role', role);
  const text = params.toString();
  return text === '' ? '/admin/members' : `/admin/members?${text}`;
}

/** Returns the role select of the filter form. */
function roleSelect(role) {
  const all = `<option value=""${role === '' ? ' selected' : ''}>${COPY.allRoles}</option>`;
  const options = ROLES.map((value) => `<option value="${escapeHtml(value)}"${value === role ? ' selected' : ''}>${escapeHtml(badgeLabel(value))}</option>`);
  return `<label for="member-role">${COPY.filterRole}</label><select id="member-role" name="role">${all}${options.join('')}</select>`;
}

/** Returns the head of the screen: the title, the search form and the export link. */
function header(query, role) {
  const field = `<label for="member-search">${COPY.search}</label><input id="member-search" name="q" type="search" value="${escapeHtml(query)}">${roleSelect(role)}`;
  const search = `<form class="members__filter" id="members-filter" method="get" action="/admin/members">${field}</form>`;
  return `<header class="members__header"><h1 class="members__title">${COPY.title}</h1>${search}<a class="members__export" href="/admin/members/export.csv">${COPY.exportCsv}</a></header>`;
}

/** Returns the bar of the bulk actions. */
function bulkBar(summary) {
  const change = button({ label: COPY.changeRole, type: 'submit', name: 'bulk', value: 'role', disabled: !summary.canChangeRole });
  const remove = button({ label: COPY.remove, kind: 'danger', type: 'submit', name: 'bulk', value: 'remove', disabled: !summary.canRemove });
  return `<div class="members__bar" role="toolbar" aria-label="${COPY.bulkActions}"><strong class="members__bar-label">${escapeHtml(summary.label)}</strong>${change}${remove}</div>`;
}

/** Returns the cell of a member: the name and below it the address. */
function personCell(member) {
  return `<span class="members__person"><b class="members__name"${attrs({ title: member.name })}>${escapeHtml(displayName(member.name))}</b><span class="members__email">${escapeHtml(member.email)}</span></span>`;
}

/** Returns the body row of one member. */
function memberRow(member, selected, now, query) {
  const tone = member.role === 'owner' ? 'highlight' : 'neutral';
  const label = badgeLabel(member.role);
  const pill = `<a class="members__role-link" href="${escapeHtml(filterHref(query, member.role))}">${badge({ label, tone })}</a>`;
  const box = checkbox({ name: 'selection', value: member.id, label: `Select ${member.name}`, checked: selected });
  const cells = [box, personCell(member), pill, escapeHtml(lastActiveLabel(member.lastActiveAt, now)), escapeHtml(formatDate(member.joinedAt))];
  return tableRow({ cells, selected, attrs: { 'data-member-id': member.id } });
}

/** Returns the table of the rows that show. */
function memberTable(rows, chosen, now, query) {
  const all = rows.length > 0 && rows.every((member) => chosen.has(member.id));
  const columns = [
    { key: 'select', label: checkbox({ label: COPY.selectAll, checked: all }) },
    { key: 'member', label: COPY.columnMember },
    { key: 'role', label: COPY.columnRole },
    { key: 'lastActive', label: COPY.columnLastActive },
    { key: 'joined', label: COPY.columnJoined },
  ];
  return dataTable({ id: 'members-table', columns, rows: rows.map((member) => memberRow(member, chosen.has(member.id), now, query)) });
}

/** Returns the Try again button inside a form that reloads the screen with the same search. */
function retryForm(query, role) {
  const q = query === '' ? '' : `<input type="hidden" name="q" value="${escapeHtml(query)}">`;
  const hidden = q + (role === '' ? '' : `<input type="hidden" name="role" value="${escapeHtml(role)}">`);
  return `<form method="get" action="/admin/members">${hidden}${button({ label: COPY.tryAgain, type: 'submit' })}</form>`;
}

/** Returns the part of the screen below its head. */
function body({ viewer, members, query, role, selection, status, now }) {
  if (status === 'loading') return banner({ text: COPY.loading });
  if (status === 'error') return banner({ text: COPY.loadError, tone: 'error', action: retryForm(query, role) });
  const rows = orderMembers(filterByRole(filterMembers(members, query), role));
  const wanted = query.trim();
  if (rows.length === 0 && (wanted !== '' || role !== '')) return emptyState({ title: wanted === '' ? COPY.noRoleMatch : `No members match “${wanted}”` });
  if (rows.length === 0 && members.length === 0) return emptyState({ title: COPY.emptyNone });
  const summary = bulkSummary(selection, members, viewer);
  const bar = summary.count > 0 ? bulkBar(summary) : '';
  const table = memberTable(rows, new Set(selection), now, query);
  return `<form class="members__bulk" method="post" action="/admin/members/bulk">${bar}${table}</form>`;
}

/** Returns the HTML of the members screen for the members that match the query. */
export function renderMembersPage({ viewer, members, query = '', role = '', selection = [], status = 'ready', now }) {
  const safeRole = ROLES.includes(role) ? role : '';
  return `<section class="members">${header(query, safeRole)}${body({ viewer, members, query, role: safeRole, selection, status, now })}</section>`;
}
