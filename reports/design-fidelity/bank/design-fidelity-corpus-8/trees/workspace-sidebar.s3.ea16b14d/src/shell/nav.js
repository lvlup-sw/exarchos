/** The navigation rules of the shell. The route kit finds the route of a location. */
import { matchRoute } from '#route-kit';

import { ROUTES } from './routes.js';

/**
 * Returns the path of a location, with no query string and no hash.
 * A location is a string, or an object with a `pathname` such as a URL.
 */
function pathOf(location) {
  const text = typeof location === 'string' ? location : String(location?.pathname ?? '');
  return text.split(/[?#]/, 1)[0];
}

/** Returns the id of the route that a location belongs to, or null when it belongs to no route. */
export function currentSection(location) {
  const route = matchRoute(ROUTES, pathOf(location));
  return route === null ? null : route.id;
}
