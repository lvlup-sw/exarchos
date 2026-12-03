/** The audit log screen. It lists each change of the team, the newest first. */
import { formatDate } from '../../shared/format.js';
import { escapeHtml } from '../../shared/html.js';
import { renderLegacyTable } from '../../shared/legacy-table.js';

import { COPY } from './copy.js';

/** The columns of the event table. */
const COLUMNS = [
  { key: 'at', label: COPY.columnWhen, render: (event) => escapeHtml(formatDate(event.at)) },
  { key: 'actor', label: COPY.columnWho },
  { key: 'action', label: COPY.columnWhat },
  { key: 'target', label: COPY.columnTarget },
];

/** Returns the events with the newest first. */
export function newestFirst(events) {
  return [...events].sort((left, right) => Date.parse(right.at) - Date.parse(left.at));
}

/** Returns the HTML of the audit log screen. */
export function renderAuditLogPage({ events }) {
  const table = renderLegacyTable({ id: 'audit-table', columns: COLUMNS, rows: newestFirst(events), rowAttrs: (event) => ({ 'data-event-id': event.id }) });
  return `<section class="audit"><h1 class="audit__title">${COPY.title}</h1>${table}</section>`;
}
