/** The navigation rules of the shell. The router kit finds the route of a location. */
import { matchRoute } from '#route-kit';

import { ROUTES } from './routes.js';

/** Returns the route that a location belongs to, or null. */
export function routeOf(location) {
  return matchRoute(ROUTES, location);
}

/** Returns the id of the route that a location belongs to, or null. */
export function currentSection(location) {
  return routeOf(location)?.id ?? null;
}
