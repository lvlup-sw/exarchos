/** The trail rules of the help centre. The wayfinder kit finds the nodes of a path. */
import { findTrail } from './wayfinder.js';

import { SITEMAP } from './sitemap.js';

/** The label of the last crumb of a path with no screen. */
const NOT_FOUND_LABEL = 'Not found';

/** Returns a path in lower case with no slash at its end. The root path stays `/`. */
export function normalisePath(path) {
  const lower = path.toLowerCase();
  return lower.length > 1 && lower.endsWith('/') ? lower.slice(0, -1) : lower;
}

/**
 * Returns what the shell shows for a path. `nodes` holds the sitemap nodes from the root to
 * the deepest node that the path reaches. `page` is the node of the path, or null for a path with no screen.
 */
export function locate(path) {
  const { nodes, exact } = findTrail(SITEMAP, normalisePath(path));
  return { nodes, page: exact ? nodes[nodes.length - 1] : null };
}

/** Returns the labels of the trail of a path. The trail of a path with no screen ends with `Not found`. */
export function trailLabels(path) {
  const { nodes, page } = locate(path);
  const labels = nodes.map((node) => node.label);
  return page === null ? [...labels, NOT_FOUND_LABEL] : labels;
}
