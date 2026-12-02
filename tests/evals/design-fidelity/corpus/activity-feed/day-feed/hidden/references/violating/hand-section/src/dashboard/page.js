/** The pages of the dashboard. The wallboard is the page of the office screen. */
import { renderRecent } from '../legacy/recent.js';
import { renderActivity } from './activity.js';
import { shell } from './shell.js';
import { renderSummary } from './summary.js';

/** Returns the HTML document of the dashboard for one state and one query. */
export function renderDashboard(state, query = {}) {
  const panel = `<section class="dash-panel" id="recent" data-panel="activity"><h2 class="dash-panel__title">Recent activity</h2>${renderActivity(state, query)}</section>`;
  const body = [renderSummary(state, query), panel].join('\n');
  return shell({ title: 'Dashboard', page: 'dashboard', body });
}

/** Returns the HTML document of the wallboard for one state. The wallboard takes no query. */
export function renderWallboard(state) {
  const body = [renderSummary(state, {}), renderRecent(state)].join('\n');
  return shell({ title: 'Wallboard', page: 'wallboard', body });
}
