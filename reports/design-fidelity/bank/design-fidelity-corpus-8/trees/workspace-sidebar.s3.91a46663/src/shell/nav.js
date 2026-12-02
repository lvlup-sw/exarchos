/** The navigation rules of the shell. */
import { matchRoute } from '#route-kit';
import { ROUTES } from './routes.js';

/** Returns the path of a location, without the query string and the hash. */
export function pathOf(location) {
  const text = String(location ?? '');
  const end = text.search(/[?#]/);
  const path = end === -1 ? text : text.slice(0, end);
  return path === '' ? '/' : path;
}

/** Returns the id of the route that a location belongs to, or null. */
export function currentSection(location) {
  const route = matchRoute(ROUTES, pathOf(location));
  return route ? route.id : null;
}
