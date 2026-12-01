/** The sidebar of the shell: the brand and the navigation. */
import { navLink } from '#route-kit';

import { ROUTES } from './routes.js';

/** Returns the HTML of the sidebar. `current` is the id of the current route, or null. */
export function renderSidebar(current) {
  const links = ROUTES.map((route) => navLink({ href: route.path, label: route.label, current: route.id === current }));
  return `<header class="shell__sidebar"><p class="shell__brand">Atlas</p><nav class="shell__nav" aria-label="Main">${links.join('')}</nav></header>`;
}
