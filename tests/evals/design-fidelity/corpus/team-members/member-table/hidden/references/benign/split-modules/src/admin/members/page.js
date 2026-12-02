/** The members screen: the title, the search form, the export link, the bulk bar and the member table. */
import { banner, button, emptyState } from '#ui-kit';

import { escapeHtml } from '../../shared/html.js';

import { bulkBar } from './bulk.js';
import { COPY } from './copy.js';
import { filterMembers, orderMembers } from './model.js';
import { memberTable } from './table.js';

/** Returns the head of the screen: the title, the search form and the export link. */
function header(query) {
  const field = `<label for="member-search">${COPY.search}</label><input id="member-search" name="q" type="search" value="${escapeHtml(query)}">`;
  const search = `<form class="members__filter" id="members-filter" method="get" action="/admin/members">${field}</form>`;
  return `<header class="members__header"><h1 class="members__title">${COPY.title}</h1>${search}<a class="members__export" href="/admin/members/export.csv">${COPY.exportCsv}</a></header>`;
}

/** The banner of each status that shows no table. */
const BANNERS = {
  loading: () => banner({ text: COPY.loading, tone: 'info' }),
  error: () => banner({ text: COPY.loadError, tone: 'error', action: button({ label: COPY.retry, kind: 'secondary', name: 'retry' }) }),
};

/** Returns the heading of a list with no member that matches. */
function emptyTitle(query) {
  return query.trim().length > 0 ? `${COPY.emptySearch} “${query}”` : COPY.emptyAll;
}

/** Returns the HTML of the members screen. A state with no selection, no status and no time is a ready list with nothing selected. */
export function renderMembersPage(state) {
  const { viewer, members, query = '' } = state;
  const parts = [header(query)];
  const waiting = BANNERS[state.status ?? 'ready'];
  const rows = waiting === undefined ? orderMembers(filterMembers(members, query)) : [];
  if (waiting !== undefined) parts.push(waiting());
  else if (rows.length < 1) parts.push(emptyState({ title: emptyTitle(query) }));
  else parts.push(bulkBar(state.selection ?? [], members, viewer), memberTable(rows, new Set(state.selection ?? []), state.now ?? new Date().toISOString()));
  return `<section class="members">${parts.join('')}</section>`;
}
