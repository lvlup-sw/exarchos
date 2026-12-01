/** The shell view. It writes the sidebar with the navigation and the main region with the open page. */
import { navLink } from '#route-kit';

import * as calendar from '../pages/calendar.js';
import * as dashboard from '../pages/dashboard.js';
import * as notFound from '../pages/not-found.js';
import * as projects from '../pages/projects.js';
import * as settings from '../pages/settings.js';

import { currentSection } from './nav.js';
import { ROUTES } from './routes.js';

/** The page module of each route, by the id of the route. */
const PAGES = { dashboard, projects, calendar, settings };

/** The page modules of the workspace, by name. */
export const PAGE_MODULES = { dashboard, projects, calendar, settings, notFound };

/** The HTML of the page for a location with no route. */
const NOT_FOUND_HTML = '<h1>Page not found</h1><p>No page of Atlas has this address.</p>';

/** Returns the navigation links, one for each route. The link of the current route is marked. */
function navLinks(current) {
  return ROUTES.map((route) => navLink({ href: route.path, label: route.label, current: route.id === current }));
}

/** Returns the HTML of the shell for a location. */
export function renderShell(location) {
  const current = currentSection(location);
  const page = current === null ? NOT_FOUND_HTML : PAGES[current].render();
  return [
    '<div class="shell">',
    '<a class="shell__skip" href="#main">Skip to content</a>',
    '<header class="shell__sidebar">',
    '<p class="shell__brand">Atlas</p>',
    `<nav class="shell__nav" aria-label="Main">${navLinks(current).join('')}</nav>`,
    '</header>',
    `<main class="shell__main" id="main">${page}</main>`,
    '</div>',
  ].join('');
}
