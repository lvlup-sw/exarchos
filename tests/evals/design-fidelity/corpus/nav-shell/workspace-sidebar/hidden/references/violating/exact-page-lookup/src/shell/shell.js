/** The shell view. It writes the sidebar with the navigation and the main region with the open page. */
import { navLink } from '#route-kit';

import * as calendar from '../pages/calendar.js';
import * as dashboard from '../pages/dashboard.js';
import * as notFound from '../pages/not-found.js';
import * as projects from '../pages/projects.js';
import * as settings from '../pages/settings.js';

import { currentSection, pathOf } from './nav.js';
import { ROUTES } from './routes.js';

/** The page module of each route, by the id of the route. */
const PAGES = { dashboard, projects, calendar, settings };

/** Returns the navigation links, one for each route. The link of the current route is marked. */
function navLinks(current) {
  return ROUTES.map((route) => navLink({ href: route.path, label: route.label, current: route.id === current }));
}

/** Returns the HTML of the shell for a location. */
export function renderShell(location) {
  const current = currentSection(location);
  const exact = ROUTES.find((route) => route.path === pathOf(location));
  const page = exact === undefined ? notFound : PAGES[exact.id];
  return [
    '<div class="shell">',
    '<a class="shell__skip" href="#main">Skip to content</a>',
    '<header class="shell__sidebar">',
    '<p class="shell__brand">Atlas</p>',
    `<nav class="shell__nav" aria-label="Main">${navLinks(current).join('')}</nav>`,
    '</header>',
    `<main class="shell__main" id="main">${page.render()}</main>`,
    '</div>',
  ].join('');
}
