/** The pages of the dashboard. The wallboard is the page of the office screen. */
import { renderRecent } from '../legacy/recent.js';
import { renderActivity } from './activity.js';
import { shell } from './shell.js';
import { renderSummary } from './summary.js';

/** Returns the HTML of the panels that the two pages share. */
function panels(state, query) {
  return [renderSummary(state, query), renderActivity(state, query)].join('\n');
}

/** Returns the HTML document of the dashboard for one state and one query. */
export function renderDashboard(state, query = {}) {
  return shell({ title: 'Dashboard', page: 'dashboard', body: panels(state, query) });
}

/** Returns the HTML document of the wallboard for one state. The wallboard takes no query and keeps the old Recent activity list. */
export function renderWallboard(state) {
  const body = [renderSummary(state, {}), renderRecent(state)].join('\n');
  return shell({ title: 'Wallboard', page: 'wallboard', body, styles: ['/legacy/recent.css'] });
}
