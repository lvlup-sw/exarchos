/** The trail rules of the help centre. */
import { findTrail } from '#wayfinder';
import { SITEMAP } from './sitemap.js';

/** The label of the last crumb of a path with no screen. */
export const NOT_FOUND_LABEL = 'Not found';

/** Returns the path in lower case with no slash at its end. The root stays `/`. */
export function normalizePath(path) {
  const lower = String(path ?? '').toLowerCase().replace(/\/+$/, '');
  return lower === '' ? '/' : lower;
}

/**
 * Returns the trail of a path. `nodes` holds the sitemap nodes from the root to the deepest node
 * that the path reaches. `found` is true when the path is a page of the last node.
 */
export function resolveTrail(path) {
  const { nodes, exact } = findTrail(SITEMAP, normalizePath(path));
  return { nodes, found: exact };
}

/** Returns the labels of the trail of a path. */
export function trailLabels(path) {
  const { nodes, found } = resolveTrail(path);
  const labels = nodes.map((node) => node.label);
  return found ? labels : [...labels, NOT_FOUND_LABEL];
}
