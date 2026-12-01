/** The shell view. It writes the sidebar with the navigation and the main region with the open page. */
import { navLink } from '#route-kit';

import { currentSection } from './nav.js';
import { pageHtml } from './page-html.js';
import { ROUTES } from './routes.js';

/** Returns the navigation links, one for each route. The link of the current route is marked. */
function navLinks(current) {
  return ROUTES.map((route) => navLink({ href: route.path, label: route.label, current: route.id === current }));
}

/** Returns the HTML of the shell for a location. */
export function renderShell(location) {
  const current = currentSection(location);
  return [
    '<div class="shell">',
    '<a class="shell__skip" href="#main">Skip to content</a>',
    '<header class="shell__sidebar">',
    '<p class="shell__brand">Atlas</p>',
    `<nav class="shell__nav" aria-label="Main">${navLinks(current).join('')}</nav>`,
    '</header>',
    `<main class="shell__main" id="main">${pageHtml(current)}</main>`,
    '</div>',
  ].join('');
}
