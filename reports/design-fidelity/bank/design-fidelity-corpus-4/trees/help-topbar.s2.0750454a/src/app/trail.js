/** The trail rules of the help centre. They give the sitemap nodes and the labels of the trail of a path. */
import { findTrail } from '#wayfinder';

import { SCREENS } from './screens.js';
import { SITEMAP } from './sitemap.js';

/** The label of the last crumb of a path with no screen. */
export const NOT_FOUND_LABEL = 'Not found';

/** Returns the path as the shell reads it: in lower case, with no slash at its end. */
export function normalizePath(path) {
  const trimmed = String(path).toLowerCase().replace(/\/+$/, '');
  return trimmed === '' ? SITEMAP.path : trimmed;
}

/**
 * Returns the trail of a path. `nodes` holds the sitemap nodes from the root to the deepest node
 * that the path reaches. `found` is true when the path is the page of the last node and that node
 * has a screen.
 */
export function readTrail(path) {
  const { nodes, exact } = findTrail(SITEMAP, normalizePath(path));
  return { nodes, found: exact && Object.hasOwn(SCREENS, nodes.at(-1).id) };
}

/** Returns the labels of the trail of a path. The trail of a path with no screen ends with `Not found`. */
export function trailLabels(path) {
  const { nodes, found } = readTrail(path);
  const labels = nodes.map((node) => node.label);
  return found ? labels : [...labels, NOT_FOUND_LABEL];
}
