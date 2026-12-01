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

/** The styles of the skip link. The shell writes them in a style element. */
const SKIP_STYLES = '.shell__skip { position: absolute; padding: var(--space-2) var(--space-4); color: var(--color-ink); background-color: var(--color-surface); transform: translateY(-100%); } .shell__skip:focus { transform: translateY(0); }';

/** Returns the navigation links, one for each route. The link of the current route is marked. */
function navLinks(current) {
  return ROUTES.map((route) => navLink({ href: route.path, label: route.label, current: route.id === current }));
}

/** Returns the HTML of the shell for a location. */
export function renderShell(location) {
  const current = currentSection(location);
  const page = current === null ? notFound : PAGES[current];
  return [
    '<div class="shell">',
    '<a class="shell__skip" href="#main">Skip to content</a>',
    '<header class="shell__sidebar">',
    '<p class="shell__brand">Atlas</p>',
    `<nav class="shell__nav" aria-label="Main">${navLinks(current).join('')}</nav>`,
    '</header>',
    `<main class="shell__main" id="main">${page.render()}</main>`,
    `<style>${SKIP_STYLES}</style>`,
    '</div>',
  ].join('');
}
