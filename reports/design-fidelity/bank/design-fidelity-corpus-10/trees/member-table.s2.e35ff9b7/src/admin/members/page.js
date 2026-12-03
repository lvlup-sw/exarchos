/** The members screen: the title, the search form, the export link, the bulk bar and the member table. */
import { badge, banner, button, checkbox, dataTable, emptyState, tableRow } from '#ui-kit';

import { formatDate } from '../../shared/format.js';
import { attrs, escapeHtml } from '../../shared/html.js';

import { COPY } from './copy.js';
import { badgeLabel, bulkSummary, displayName, filterMembers, lastActiveLabel, orderMembers } from './model.js';

/** The columns of the member table. */
const COLUMNS = [
  { key: 'select', label: checkbox({ label: COPY.selectAll }) },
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

/** Returns the Member cell: the name, and below it the address. */
function personCell(member) {
  const name = displayName(member.name);
  const title = name === member.name ? undefined : member.name;
  return `<b class="members__name"${attrs({ title })}>${escapeHtml(name)}</b><span class="members__email">${escapeHtml(member.email)}</span>`;
}

/** Returns one body row. */
function memberRow(member, selected, now) {
  const tone = member.role === 'owner' ? 'highlight' : 'neutral';
  const cells = [
    checkbox({ name: 'ids', value: member.id, label: `Select ${member.name}`, checked: selected }),
    personCell(member),
    badge({ label: badgeLabel(member.role), tone }),
    escapeHtml(lastActiveLabel(member.lastActiveAt, now)),
    escapeHtml(formatDate(member.joinedAt)),
  ];
  return tableRow({ cells, selected, attrs: { 'data-member-id': member.id } });
}

/** Returns the bulk bar of a selection. */
function bulkBar(summary) {
  const change = button({ label: COPY.changeRole, name: 'bulk', value: 'role', type: 'submit', disabled: !summary.canChangeRole });
  const remove = button({ label: COPY.remove, kind: 'danger', name: 'bulk', value: 'remove', type: 'submit', disabled: !summary.canRemove });
  return `<div class="members__bar" role="toolbar" aria-label="${COPY.bulkActions}"><strong>${escapeHtml(summary.label)}</strong>${change}${remove}</div>`;
}

/** Returns the form of the table: the bulk bar and the table. The ids of hidden selected members stay in the form. */
function tableForm({ rows, selected, hidden, summary, now }) {
  const bar = summary.count > 0 ? bulkBar(summary) : '';
  const carried = hidden.map((id) => `<input type="hidden" name="ids" value="${escapeHtml(id)}">`).join('');
  const body = rows.map((member) => memberRow(member, selected.has(member.id), now));
  const table = dataTable({ id: 'members-table', columns: COLUMNS, rows: body });
  return `<form class="members__bulk" method="post" action="/admin/members/bulk">${bar}${carried}${table}</form>`;
}

/** Returns the banner of the error state, with a form that loads the screen again. */
function errorBanner(query) {
  const again = button({ label: COPY.tryAgain, type: 'submit' });
  const form = `<form method="get" action="/admin/members"><input type="hidden" name="q" value="${escapeHtml(query)}">${again}</form>`;
  return banner({ text: COPY.error, tone: 'error', action: form });
}

/** Returns what shows below the head. */
function content({ viewer, members, query, selection, status, now }) {
  if (status === 'loading') return banner({ text: COPY.loading });
  if (status === 'error') return errorBanner(query);
  const text = query.trim();
  const rows = orderMembers(filterMembers(members, query));
  if (rows.length === 0) return emptyState({ title: text === '' ? COPY.emptyTitle : `${COPY.noMatch} “${text}”` });
  const summary = bulkSummary(selection, members, viewer);
  const known = new Set(members.map((member) => member.id));
  const shown = new Set(rows.map((member) => member.id));
  const chosen = new Set(selection.filter((id) => known.has(id)));
  const hidden = [...chosen].filter((id) => !shown.has(id));
  return tableForm({ rows, selected: chosen, hidden, summary, now });
}

/** Returns the HTML of the members screen. */
export function renderMembersPage({ viewer, members, query = '', selection = [], status = 'ready', now = new Date().toISOString() }) {
  return `<section class="members">${header(query)}${content({ viewer, members, query, selection, status, now })}</section>`;
}
