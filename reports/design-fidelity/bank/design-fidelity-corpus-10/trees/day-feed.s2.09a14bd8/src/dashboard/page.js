/** The pages of the dashboard. The wallboard is the page of the office screen. */
import { renderActivity } from './activity.js';
import { shell } from './shell.js';
import { renderSummary } from './summary.js';

/** Returns the HTML of the panels of a page. Each page shows the Activity panel. */
function panels(state, query, events) {
  return [renderSummary(state, query), events(state, query)].join('\n');
}

/** Returns the HTML document of the dashboard for one state and one query. */
export function renderDashboard(state, query = {}) {
  return shell({ title: 'Dashboard', page: 'dashboard', body: panels(state, query, renderActivity) });
}

/** Returns the HTML document of the wallboard for one state. The wallboard takes no query. */
export function renderWallboard(state) {
  return shell({ title: 'Wallboard', page: 'wallboard', body: panels(state, {}, (s, q) => renderActivity(s, q, { filters: false })) });
}
