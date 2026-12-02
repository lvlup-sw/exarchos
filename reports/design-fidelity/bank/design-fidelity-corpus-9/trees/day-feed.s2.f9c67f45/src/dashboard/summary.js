/** The service summary of the dashboard: one row for each service, with its status and its uptime. */
import { icon } from '#icon-kit';
import { clock } from '#time-kit';

import { badge, card, chip, escapeHtml } from '../kit/index.js';
import { selectNow, selectRange, selectServices, selectWorkspace } from '../store/selectors.js';
import { dashboardHref, queryKind } from './query.js';

/** The badge tone of each service status. */
const TONES = { healthy: 'success', degraded: 'warning', down: 'danger' };

/** The label of each range of the summary. */
const RANGE_LABELS = { '24h': 'Last 24 hours', '7d': 'Last 7 days' };

/** Returns the row of one service. */
function serviceRow(service) {
  const status = badge({ label: service.status, tone: TONES[service.status] ?? 'neutral' });
  return `<tr data-service="${escapeHtml(service.id)}"><th scope="row">${icon('server')} ${escapeHtml(service.name)}</th><td>${status}</td><td>${escapeHtml(service.uptime)}</td></tr>`;
}

/** Returns the HTML of the service summary for one state and one query. A range link keeps the kind filter of the query. */
export function renderSummary(state, query = {}) {
  const range = selectRange(query);
  const kind = queryKind(query);
  const ranges = Object.entries(RANGE_LABELS)
    .map(([id, label]) => chip({ label, href: dashboardHref(id, kind), selected: id === range, attrs: { 'data-range': id } }))
    .join('');
  const rows = selectServices(state, range).map(serviceRow).join('');
  const asOf = clock(selectNow(state), selectWorkspace(state).utcOffsetMinutes);
  const body = `<nav class="dash-summary__ranges" aria-label="Range">${ranges}</nav><table class="dash-summary__table"><tbody>${rows}</tbody></table><p class="dash-summary__note">As of ${asOf}</p>`;
  return card({ title: 'Services', body, attrs: { id: 'services', 'data-panel': 'services' } });
}
