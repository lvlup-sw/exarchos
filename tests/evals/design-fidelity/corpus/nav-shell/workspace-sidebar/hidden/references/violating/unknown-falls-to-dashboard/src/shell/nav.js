/** The navigation rules of the shell. The router kit finds the route of a location. */
import { matchRoute } from '#route-kit';

import { ROUTES } from './routes.js';

/** Returns the path of a location: the part before the query string and the hash. */
export function pathOf(location) {
  return location.split(/[?#]/)[0];
}

/** Returns the route that a location belongs to, or null. */
export function routeOf(location) {
  return matchRoute(ROUTES, pathOf(location));
}

/** Returns the id of the route that a location belongs to. A location with no route gives the Dashboard route. */
export function currentSection(location) {
  return routeOf(location)?.id ?? 'dashboard';
}
