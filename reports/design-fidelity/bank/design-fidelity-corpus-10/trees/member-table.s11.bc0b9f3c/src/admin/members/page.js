/** The members screen: the title, the search form, the export link, the bulk bar and the member table. */
import { badge, banner, button, checkbox, dataTable, emptyState, tableRow } from '#ui-kit';

import { formatDate } from '../../shared/format.js';
import { escapeHtml } from '../../shared/html.js';

import { COPY } from './copy.js';
import { bulkSummary, displayName, filterMembers, lastActiveLabel, orderMembers, roleLabel } from './model.js';

/** Returns the head of the screen: the title, the search form and the export link. */
function header(query) {
  const field = `<label for="member-search">${COPY.search}</label><input id="member-search" name="q" type="search" value="${escapeHtml(query)}">`;
  const search = `<form class="members__filter" id="members-filter" method="get" action="/admin/members">${field}</form>`;
  return `<header class="members__header"><h1 class="members__title">${COPY.title}</h1>${search}<a class="members__export" href="/admin/members/export.csv">${COPY.exportCsv}</a></header>`;
}

/** Returns the badge of a role. An owner has the purple badge and each other role has the grey one. */
function roleBadge(role) {
  const label = role === 'viewer' ? COPY.viewerBadge : roleLabel(role);
  return badge({ label, tone: role === 'owner' ? 'highlight' : 'neutral' });
}

/** The columns of the table. A column with `narrowHidden` drops out of the narrow layout. */
const COLUMNS = [
  { key: 'select' },
  { key: 'member' },
  { key: 'role' },
  { key: 'lastActive' },
  { key: 'joined', narrowHidden: true },
];

/** Returns the class that the screen derives from a column that drops out of the narrow layout, or an empty text. */
function columnClass(column) {
  return column.narrowHidden === true ? `members__col-${column.key}` : '';
}

/** Adds the class of each column to the cells of a row or head, in column order. */
function classifyCells(html, tag, base) {
  let index = 0;
  return html.replaceAll(new RegExp(`<${tag} class="${base}"`, 'g'), (match) => {
    const name = columnClass(COLUMNS[index++]);
    return name === '' ? match : `<${tag} class="${base} ${name}"`;
  });
}

/** Returns one body row. */
function memberRow(member, selected, now) {
  const person = `<span class="members__person"><b class="members__name">${escapeHtml(displayName(member.name))}</b><span class="members__email">${escapeHtml(member.email)}</span></span>`;
  const box = checkbox({ name: 'member', value: member.id, label: `${COPY.selectMember} ${member.name}`, checked: selected });
  const cells = [box, person, roleBadge(member.role), escapeHtml(lastActiveLabel(member.lastActiveAt, now)), escapeHtml(formatDate(member.joinedAt))];
  return classifyCells(tableRow({ cells, selected, attrs: { 'data-member-id': member.id } }), 'td', 'kit-table__cell');
}

/** Returns the member table. The head checkbox is checked when each shown member is selected. */
function memberTable(rows, chosen, now) {
  const all = rows.length > 0 && rows.every((member) => chosen.has(member.id));
  const labels = {
    select: checkbox({ label: COPY.selectAll, checked: all }),
    member: COPY.columnMember,
    role: COPY.columnRole,
    lastActive: COPY.columnLastActive,
    joined: COPY.columnJoined,
  };
  const columns = COLUMNS.map((column) => ({ key: column.key, label: labels[column.key] }));
  const table = dataTable({ id: 'members-table', columns, rows: rows.map((member) => memberRow(member, chosen.has(member.id), now)) });
  return table.replace(/<thead>.*?<\/thead>/s, (head) => classifyCells(head, 'th', 'kit-table__head'));
}

/** Returns the bulk bar for a selection of one member or more. */
function bulkBar(summary) {
  const change = button({ label: COPY.changeRole, name: 'bulk', value: 'role', disabled: !summary.canChangeRole });
  const remove = button({ label: COPY.remove, kind: 'danger', name: 'bulk', value: 'remove', disabled: !summary.canRemove });
  return `<div class="members__bar" role="toolbar" aria-label="${COPY.bulkActions}"><strong class="members__count">${escapeHtml(summary.label)}</strong>${change}${remove}</div>`;
}

/** Returns what the screen shows below its head. */
function content({ viewer, members, query, selection, status, now }) {
  if (status === 'loading') return banner({ text: COPY.loading });
  if (status === 'error') return banner({ text: COPY.loadError, tone: 'error', action: button({ label: COPY.retry }) });
  const rows = orderMembers(filterMembers(members, query));
  if (rows.length === 0) {
    const text = query.trim() === '' ? COPY.emptyNone : `${COPY.emptyMatch}${query.trim()}”`;
    return emptyState({ title: text });
  }
  const chosen = new Set(selection);
  const summary = bulkSummary(selection, members, viewer);
  const bar = summary.count > 0 ? bulkBar(summary) : '';
  return `${bar}${memberTable(rows, chosen, now)}`;
}

/** Returns the HTML of the members screen. */
export function renderMembersPage({ viewer = {}, members, query = '', selection = [], status = 'ready', now = new Date().toISOString() }) {
  return `<section class="members">${header(query)}${content({ viewer, members, query, selection, status, now })}</section>`;
}
