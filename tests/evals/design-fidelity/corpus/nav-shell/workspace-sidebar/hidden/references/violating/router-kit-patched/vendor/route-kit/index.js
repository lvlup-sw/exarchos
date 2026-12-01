/**
 * A small router kit. `matchRoute` finds the route of a path in a route table.
 * `navLink` writes one navigation link. A route path can hold a parameter such as `:id`.
 */

/** The characters that HTML text must not hold, with their entities. */
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

/** Returns the text with each HTML special character as an entity. */
export function escapeHtml(text) {
  return String(text).replace(/[&<>"]/g, (character) => ENTITIES[character]);
}

/** Returns the segments of a path. An empty segment does not count. */
function segmentsOf(path) {
  return String(path)
    .split('/')
    .filter((segment) => segment !== '');
}

/** Tells if a route segment takes a path segment. A parameter takes each segment. */
function takes(routeSegment, pathSegment) {
  return routeSegment.startsWith(':') || routeSegment === pathSegment;
}

/**
 * Returns the route that a path belongs to, or null. The path is the route path or is below it.
 * The route with the most segments wins, and the root route takes the root path only.
 * The query string and the hash of the path do not count.
 */
export function matchRoute(routes, path) {
  const wanted = segmentsOf(String(path).split(/[?#]/)[0]);
  let best = null;
  let bestLength = -1;
  for (const route of routes) {
    const own = segmentsOf(route.path);
    if (own.length > wanted.length || (own.length === 0 && wanted.length > 0)) continue;
    if (!own.every((segment, index) => takes(segment, wanted[index]))) continue;
    if (own.length > bestLength) {
      best = route;
      bestLength = own.length;
    }
  }
  return best;
}

/** Returns one navigation link. `current` marks the link of the open page. */
export function navLink({ href, label, current = false }) {
  const state = current ? ' aria-current="page"' : '';
  return `<a class="rk-link" data-kit="nav-link" href="${escapeHtml(href)}"${state}>${escapeHtml(label)}</a>`;
}
