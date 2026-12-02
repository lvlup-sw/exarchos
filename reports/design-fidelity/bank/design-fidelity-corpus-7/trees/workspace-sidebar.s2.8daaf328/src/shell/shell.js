/** The shell view. It holds the sidebar with the navigation and the main region with the open page. */
import { navLink } from '#route-kit';
import { render as dashboard } from '../pages/dashboard.js';
import { render as projects } from '../pages/projects.js';
import { render as calendar } from '../pages/calendar.js';
import { render as settings } from '../pages/settings.js';
import { render as notFound } from '../pages/not-found.js';
import { currentSection } from './nav.js';
import { ROUTES } from './routes.js';

/** The page renderer of each route id. */
const PAGES = { dashboard, projects, calendar, settings };

/** Returns the HTML of the shell for a location. */
export function renderShell(location) {
  const section = currentSection(location);
  const links = ROUTES.map((route) =>
    navLink({ href: route.path, label: route.label, current: route.id === section }),
  ).join('\n      ');
  const page = section === null ? notFound() : PAGES[section]();
  return `<div class="shell">
  <a class="shell__skip" href="#main">Skip to content</a>
  <header class="shell__sidebar">
    <p class="shell__brand">Atlas</p>
    <nav class="shell__nav" aria-label="Main">
      ${links}
    </nav>
  </header>
  <main class="shell__main" id="main">
    ${page}
  </main>
</div>`;
}
