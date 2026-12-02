/** The pages of the dashboard. The wallboard is the page of the office screen. */
import { renderRecent } from '../legacy/recent.js';
import { renderActivity } from './activity.js';
import { STYLESHEETS, shell } from './shell.js';
import { renderSummary } from './summary.js';

/** The stylesheets of the dashboard. Only the wallboard shows the old list, so only it loads the styles of that list. */
const DASHBOARD_STYLESHEETS = STYLESHEETS.filter((href) => !href.startsWith('/legacy/'));

/** Returns the HTML document of the dashboard for one state and one query. */
export function renderDashboard(state, query = {}) {
  const body = [renderSummary(state, query), renderActivity(state, query)].join('\n');
  return shell({ title: 'Dashboard', page: 'dashboard', body, activityLabel: 'Activity', stylesheets: DASHBOARD_STYLESHEETS });
}

/** Returns the HTML document of the wallboard for one state. The wallboard takes no query and keeps the old list. */
export function renderWallboard(state) {
  const body = [renderSummary(state, {}), renderRecent(state)].join('\n');
  return shell({ title: 'Wallboard', page: 'wallboard', body });
}
