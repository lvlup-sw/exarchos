/** The trail rules of the help centre. The wayfinder kit finds the nodes of a path. A list of paths tells if a path has a screen. */
import { findTrail } from '#wayfinder';

import { SITEMAP } from './sitemap.js';

/** The label of the last crumb of a path with no screen. */
const NOT_FOUND_LABEL = 'Not found';

/** The paths that have a screen module. */
const SCREEN_PATHS = ['/', '/guides', '/guides/install', '/guides/billing', '/status', '/contact'];

/** Returns a path in lower case with no slash at its end. The root path stays `/`. */
export function normalisePath(path) {
  const lower = path.toLowerCase();
  return lower.length > 1 && lower.endsWith('/') ? lower.slice(0, -1) : lower;
}

/**
 * Returns what the shell shows for a path. `nodes` holds the sitemap nodes from the root to
 * the deepest node that the path reaches. `page` is the node of a path of `SCREEN_PATHS`, or null for a path with no screen.
 */
export function locate(path) {
  const clean = normalisePath(path);
  const { nodes, exact } = findTrail(SITEMAP, clean);
  return { nodes, page: exact && SCREEN_PATHS.includes(clean) ? nodes[nodes.length - 1] : null };
}

/** Returns the labels of the trail of a path. The trail of a path with no screen ends with `Not found`. */
export function trailLabels(path) {
  const { nodes, page } = locate(path);
  const labels = nodes.map((node) => node.label);
  return page === null ? [...labels, NOT_FOUND_LABEL] : labels;
}
