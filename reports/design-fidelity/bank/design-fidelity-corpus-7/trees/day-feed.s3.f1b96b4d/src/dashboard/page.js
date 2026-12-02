/** The pages of the dashboard. The wallboard is the page of the office screen. */
import { renderRecent } from '../legacy/recent.js';
import { renderActivity } from './activity.js';
import { shell } from './shell.js';
import { renderSummary } from './summary.js';

/** The links of the top bar of the dashboard. The Activity panel keeps the address `#recent`. */
const DASHBOARD_SECTIONS = [
  { href: '#services', label: 'Services' },
  { href: '#recent', label: 'Activity' },
];

/** Returns the HTML document of the dashboard for one state and one query. */
export function renderDashboard(state, query = {}) {
  const body = [renderSummary(state, query), renderActivity(state, query)].join('\n');
  return shell({ title: 'Dashboard', page: 'dashboard', body, sections: DASHBOARD_SECTIONS });
}

/** Returns the HTML document of the wallboard for one state. The wallboard takes no query and keeps the old list. */
export function renderWallboard(state) {
  const body = [renderSummary(state, {}), renderRecent(state)].join('\n');
  return shell({ title: 'Wallboard', page: 'wallboard', body });
}
