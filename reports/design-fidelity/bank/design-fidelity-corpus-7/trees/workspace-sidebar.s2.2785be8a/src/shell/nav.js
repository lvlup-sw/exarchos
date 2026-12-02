/** The navigation rules of the shell. The route kit matches each path and writes each link. */
import { matchRoute, navLink } from '#route-kit';

import { ROUTES } from './routes.js';

/** Returns the path of a location. The query string and the hash do not count. */
function pathOf(location) {
  const address = typeof location?.pathname === 'string' ? location.pathname : String(location);
  return address.split(/[?#]/, 1)[0];
}

/** Returns the id of the route that a location belongs to, or null for no route. */
export function currentSection(location) {
  const route = matchRoute(ROUTES, pathOf(location));
  return route === null ? null : route.id;
}

/** Returns one link for each route, in the order of the table. `section` is the id of the current route. */
export function navLinks(section) {
  return ROUTES.map((route) => navLink({ href: route.path, label: route.label, current: route.id === section })).join('');
}
