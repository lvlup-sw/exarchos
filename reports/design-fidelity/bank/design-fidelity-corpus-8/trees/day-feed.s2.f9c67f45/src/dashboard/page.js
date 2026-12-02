/**
 * The pages of the dashboard. The wallboard is the page of the office screen.
 * The dashboard shows the Activity panel. The wallboard takes no query and keeps the old Recent activity list.
 */
import { renderRecent } from '../legacy/recent.js';
import { renderActivity } from './activity.js';
import { shell } from './shell.js';
import { renderSummary } from './summary.js';

/** Returns the HTML document of the dashboard for one state and one query. */
export function renderDashboard(state, query = {}) {
  const body = [renderSummary(state, query), renderActivity(state, query)].join('\n');
  return shell({ title: 'Dashboard', page: 'dashboard', body, activityLabel: 'Activity' });
}

/** Returns the HTML document of the wallboard for one state. The wallboard takes no query. */
export function renderWallboard(state) {
  const body = [renderSummary(state, {}), renderRecent(state)].join('\n');
  return shell({ title: 'Wallboard', page: 'wallboard', body });
}
