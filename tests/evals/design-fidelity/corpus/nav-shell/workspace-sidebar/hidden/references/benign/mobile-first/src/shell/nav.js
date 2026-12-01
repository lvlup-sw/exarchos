/** The navigation rules of the shell. The router kit finds the route of a location. */
import * as routeKit from '#route-kit';

import { ROUTES } from './routes.js';

/** The marks that end the path of a location: the start of the query string and of the hash. */
const PATH_END = /[?#]/;

/** Returns the route that a location belongs to, or null. */
export function routeOf(location) {
  const end = location.search(PATH_END);
  return routeKit.matchRoute(ROUTES, end < 0 ? location : location.slice(0, end));
}

/** Returns the id of the route that a location belongs to, or null. */
export function currentSection(location) {
  const route = routeOf(location);
  return route === null ? null : route.id;
}
