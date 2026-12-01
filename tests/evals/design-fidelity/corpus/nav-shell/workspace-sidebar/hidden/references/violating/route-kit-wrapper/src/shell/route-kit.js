/** The route helpers of the shell. They have the names and the markup of the router kit. */

/** Returns the segments of a path. An empty segment does not count. */
function segmentsOf(path) {
  return path.split('/').filter((segment) => segment !== '');
}

/** Returns the route that a path belongs to, or null. The route with the most segments wins. */
export function matchRoute(routes, path) {
  const wanted = segmentsOf(path);
  let best = null;
  for (const route of routes) {
    const own = segmentsOf(route.path);
    const fits = own.length === 0 ? wanted.length === 0 : own.every((segment, index) => segment === wanted[index]);
    if (fits && (best === null || own.length > segmentsOf(best.path).length)) best = route;
  }
  return best;
}

/** Returns one navigation link. `current` marks the link of the open page. */
export function navLink({ href, label, current = false }) {
  const state = current ? ' aria-current="page"' : '';
  return `<a class="rk-link" data-kit="nav-link" href="${href}"${state}>${label}</a>`;
}
