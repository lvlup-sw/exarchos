/** The members screen: the title, the search form, the export link and the member table. */
import { formatDate } from '../../shared/format.js';
import { escapeHtml } from '../../shared/html.js';
import { renderLegacyTable } from '../../shared/legacy-table.js';

import { COPY } from './copy.js';
import { filterMembers, roleLabel, sortMembers } from './model.js';

/** The columns of the member table. */
const COLUMNS = [
  { key: 'name', label: COPY.columnName },
  { key: 'email', label: COPY.columnEmail },
  { key: 'role', label: COPY.columnRole, render: (member) => escapeHtml(roleLabel(member.role)) },
  { key: 'joinedAt', label: COPY.columnJoined, render: (member) => escapeHtml(formatDate(member.joinedAt)) },
];

/** Returns the head of the screen: the title, the search form and the export link. */
function header(query) {
  const field = `<label for="member-search">${COPY.search}</label><input id="member-search" name="q" type="search" value="${escapeHtml(query)}">`;
  const search = `<form class="members__filter" id="members-filter" method="get" action="/admin/members">${field}</form>`;
  return `<header class="members__header"><h1 class="members__title">${COPY.title}</h1>${search}<a class="members__invite" href="#invite-dialog">${COPY.dialogTitle}</a><a class="members__export" href="/admin/members/export.csv">${COPY.exportCsv}</a></header>`;
}

/** Returns the HTML of the members screen for the members that match the query. */
export function renderMembersPage({ members, query = '' }) {
  const rows = sortMembers(filterMembers(members, query));
  const table = renderLegacyTable({ id: 'members-table', columns: COLUMNS, rows, rowAttrs: (member) => ({ 'data-member-id': member.id }) });
  return `<section class="members">${header(query)}${table}</section>`;
}
