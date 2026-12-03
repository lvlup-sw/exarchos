/** The pages of the dashboard. The wallboard is the page of the office screen. */
import { renderRecent } from '../legacy/recent.js';
import { renderActivity } from './activity.js';
import { shell } from './shell.js';
import { renderSummary } from './summary.js';

/** Returns the HTML of the panels of a page. The wallboard keeps the old list of recent events. */
function panels(state, query, page) {
  const events = page === 'wallboard' ? renderRecent(state) : renderActivity(state, query);
  return [renderSummary(state, query), events].join('\n');
}

/** Returns the HTML document of the dashboard for one state and one query. */
export function renderDashboard(state, query = {}) {
  return shell({ title: 'Dashboard', page: 'dashboard', body: panels(state, query, 'dashboard') });
}

/** Returns the HTML document of the wallboard for one state. The wallboard takes no query. */
export function renderWallboard(state) {
  return shell({ title: 'Wallboard', page: 'wallboard', body: panels(state, {}, 'wallboard') });
}
