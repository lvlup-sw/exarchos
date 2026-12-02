/** The pages of the dashboard. The wallboard is the page of the office screen. */
import { renderRecent } from '../legacy/recent.js';
import { shell } from './shell.js';
import { renderSummary } from './summary.js';

/** Returns the HTML of the panels that the two pages share. */
function panels(state, query) {
  return [renderSummary(state, query), renderRecent(state)].join('\n');
}

/** Returns the HTML document of the dashboard for one state and one query. */
export function renderDashboard(state, query = {}) {
  return shell({ title: 'Dashboard', page: 'dashboard', body: panels(state, query) });
}

/** Returns the HTML document of the wallboard for one state. The wallboard takes no query. */
export function renderWallboard(state) {
  return shell({ title: 'Wallboard', page: 'wallboard', body: panels(state, {}) });
}
