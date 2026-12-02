/** The navigation rules of the shell. */
import { matchRoute, navLink } from '#route-kit';
import { ROUTES } from './routes.js';

/** Returns the path of a location without its query string and its hash. */
function pathOf(location) {
  return String(location).split(/[?#]/, 1)[0];
}

/** Returns the id of the route that a location belongs to, or null. */
export function currentSection(location) {
  const route = matchRoute(ROUTES, pathOf(location));
  return route ? route.id : null;
}

/** Returns the navigation links, one for each route, with the current link marked. */
export function renderNavLinks(location) {
  const current = currentSection(location);
  return ROUTES.map((route) => navLink({ href: route.path, label: route.label, current: route.id === current })).join('');
}
