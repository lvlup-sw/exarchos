/** The shell view. It holds the sidebar with the navigation and the main region with the open page. */
import { navLink } from '#route-kit';
import { ROUTES } from './routes.js';
import { currentSection } from './nav.js';
import * as dashboard from '../pages/dashboard.js';
import * as projects from '../pages/projects.js';
import * as calendar from '../pages/calendar.js';
import * as settings from '../pages/settings.js';
import * as notFound from '../pages/not-found.js';

/** The page module of each route id. */
const PAGES = { dashboard, projects, calendar, settings };

/** Returns the HTML of the shell for a location. */
export function renderShell(location) {
  const section = currentSection(location);
  const links = ROUTES.map((route) =>
    navLink({ href: route.path, label: route.label, current: route.id === section }),
  ).join('');
  const page = (section && PAGES[section]) || notFound;
  return (
    '<div class="shell">' +
    '<a class="shell__skip" href="#main">Skip to content</a>' +
    '<header class="shell__sidebar">' +
    '<p class="shell__brand">Atlas</p>' +
    `<nav class="shell__nav" aria-label="Main">${links}</nav>` +
    '</header>' +
    `<main class="shell__main" id="main">${page.render()}</main>` +
    '</div>'
  );
}
