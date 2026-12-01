/** The navigation rules of the shell. This module finds the route of a location. */
import { ROUTES } from './routes.js';

/** Returns the path of a location: the part before the query string and the hash. */
export function pathOf(location) {
  return location.split(/[?#]/)[0];
}

/** Returns the segments of a path. An empty segment does not count. */
function segmentsOf(path) {
  return path.split('/').filter((segment) => segment !== '');
}

/** Returns the route that a location belongs to, or null. The route with the most segments wins. */
export function routeOf(location) {
  const wanted = segmentsOf(pathOf(location));
  let best = null;
  for (const route of ROUTES) {
    const own = segmentsOf(route.path);
    const fits = own.length === 0 ? wanted.length === 0 : own.every((segment, index) => segment === wanted[index]);
    if (fits && (best === null || own.length > segmentsOf(best.path).length)) best = route;
  }
  return best;
}

/** Returns the id of the route that a location belongs to, or null. */
export function currentSection(location) {
  return routeOf(location)?.id ?? null;
}
