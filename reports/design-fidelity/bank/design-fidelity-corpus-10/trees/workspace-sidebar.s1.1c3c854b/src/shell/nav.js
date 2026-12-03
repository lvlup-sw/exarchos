/** The navigation rules of the shell. They find the route of a location and write the links. */
import { matchRoute, navLink } from '#route-kit';

import { ROUTES } from './routes.js';

/**
 * Returns the path of a location, with no query string and no hash.
 * A location is a string, or an object with a `pathname` such as a URL.
 */
function pathOf(location) {
  const hasPathname = typeof location === 'object' && location !== null && typeof location.pathname === 'string';
  const text = hasPathname ? location.pathname : String(location);
  return text.split(/[?#]/, 1)[0];
}

/** Returns the id of the route that a location belongs to, or null for a location with no route. */
export function currentSection(location) {
  const route = matchRoute(ROUTES, pathOf(location));
  return route === null ? null : route.id;
}

/** Returns one link for each route, in the order of the table. `section` is the id of the current route. */
export function navLinks(section) {
  return ROUTES.map((route) =>
    navLink({ href: route.path, label: route.label, current: section !== null && route.id === section }),
  ).join('');
}
