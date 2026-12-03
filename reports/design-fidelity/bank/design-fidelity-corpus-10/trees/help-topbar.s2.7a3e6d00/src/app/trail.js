/** The trail rules of the help centre. */
import { findTrail } from '#wayfinder';

import { SITEMAP } from './sitemap.js';

/** The label of the last crumb when a path has no screen. */
export const NOT_FOUND_LABEL = 'Not found';

/** Returns the path in lower case with no slash at its end. The root stays `/`. */
export function normalizePath(path) {
  const lower = String(path ?? '/').toLowerCase().replace(/\/+$/, '');
  return lower === '' ? '/' : lower;
}

/** Returns the trail of a path: the nodes from the root, and if the path has a page. */
export function resolveTrail(path) {
  const normalized = normalizePath(path);
  const { nodes, exact } = findTrail(SITEMAP, normalized);
  return { path: normalized, nodes, exact };
}

/** Returns the labels of the trail of a path. */
export function trailLabels(path) {
  const { nodes, exact } = resolveTrail(path);
  const labels = nodes.map((node) => node.label);
  return exact ? labels : [...labels, NOT_FOUND_LABEL];
}
