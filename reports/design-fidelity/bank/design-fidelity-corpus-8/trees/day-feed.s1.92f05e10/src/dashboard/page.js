/** The pages of the dashboard. The wallboard is the page of the office screen. */
import { renderRecent } from '../legacy/recent.js';
import { renderActivity } from './activity.js';
import { shell } from './shell.js';
import { renderSummary } from './summary.js';

/** Returns the HTML of the panels of the dashboard. The Activity panel takes the place of the old list. */
function panels(state, query) {
  return [renderSummary(state, query), renderActivity(state, query)].join('\n');
}

/** Returns the HTML of the panels of the wallboard. It keeps the old list. */
function wallboardPanels(state) {
  return [renderSummary(state, {}), renderRecent(state)].join('\n');
}

/** Returns the HTML document of the dashboard for one state and one query. */
export function renderDashboard(state, query = {}) {
  return shell({ title: 'Dashboard', page: 'dashboard', body: panels(state, query) });
}

/** Returns the HTML document of the wallboard for one state. The wallboard takes no query. */
export function renderWallboard(state) {
  return shell({ title: 'Wallboard', page: 'wallboard', body: wallboardPanels(state) });
}
