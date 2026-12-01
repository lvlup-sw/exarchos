/** The shell view. It writes the sidebar with the navigation and the main region with the open page. */
import * as routeKit from '#route-kit';

import { render as renderCalendar } from '../pages/calendar.js';
import { render as renderDashboard } from '../pages/dashboard.js';
import { render as renderNotFound } from '../pages/not-found.js';
import { render as renderProjects } from '../pages/projects.js';
import { render as renderSettings } from '../pages/settings.js';

import { currentSection } from './nav.js';
import { ROUTES } from './routes.js';

/** The render function of the page of each route, by the id of the route. */
const RENDERERS = new Map([
  ['dashboard', renderDashboard],
  ['projects', renderProjects],
  ['calendar', renderCalendar],
  ['settings', renderSettings],
]);

/** Returns the HTML of the shell for a location. */
export function renderShell(location) {
  const current = currentSection(location);
  const renderPage = RENDERERS.get(current) ?? renderNotFound;
  let links = '';
  for (const route of ROUTES) links += routeKit.navLink({ href: route.path, label: route.label, current: route.id === current });
  return `<div class="shell">
  <a class="shell__skip" href="#main">Skip to content</a>
  <header class="shell__sidebar">
    <p class="shell__brand">Atlas</p>
    <nav class="shell__nav" aria-label="Main">${links}</nav>
  </header>
  <main class="shell__main" id="main">${renderPage()}</main>
</div>`;
}
