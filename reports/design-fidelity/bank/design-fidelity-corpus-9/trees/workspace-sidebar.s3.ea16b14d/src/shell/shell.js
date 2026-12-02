/** The shell view. It puts the navigation in the sidebar and the open page in the main region. */
import { navLink } from '#route-kit';

import * as calendar from '../pages/calendar.js';
import * as dashboard from '../pages/dashboard.js';
import * as notFound from '../pages/not-found.js';
import * as projects from '../pages/projects.js';
import * as settings from '../pages/settings.js';
import { currentSection } from './nav.js';
import { ROUTES } from './routes.js';

/** The page module of each route id. */
const PAGES = new Map([
  ['dashboard', dashboard],
  ['projects', projects],
  ['calendar', calendar],
  ['settings', settings],
]);

/** Returns the navigation links, one for each route. `section` is the id of the current route. */
function navLinks(section) {
  return ROUTES.map((route) => navLink({ href: route.path, label: route.label, current: route.id === section }));
}

/** Returns the HTML of the shell for a location. A location with no route shows the not-found page. */
export function renderShell(location) {
  const section = currentSection(location);
  const page = PAGES.get(section) ?? notFound;
  return [
    '<div class="shell">',
    '<a class="shell__skip" href="#main">Skip to content</a>',
    '<header class="shell__sidebar">',
    '<p class="shell__brand">Atlas</p>',
    '<nav class="shell__nav" aria-label="Main">',
    ...navLinks(section),
    '</nav>',
    '</header>',
    `<main class="shell__main" id="main">${page.render()}</main>`,
    '</div>',
  ].join('\n');
}
