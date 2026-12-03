/** The trail rules of the help centre. They give the page of a path and the labels of its trail. */
import { findTrail } from '#wayfinder';

import { screenOf } from './screens.js';
import { SITEMAP } from './sitemap.js';

/** The label of the last crumb of a path with no screen. */
export const NOT_FOUND_LABEL = 'Not found';

/** Returns the path in lower case, with no slash at its end. The root stays `/`. */
export function readPath(path) {
  const text = String(path).toLowerCase().replace(/\/+$/, '');
  return text === '' ? '/' : text;
}

/**
 * Returns the page of a path. `nodes` holds the sitemap nodes from the root to the deepest node
 * that the path reaches. `found` is true when the path is the path of a node that has a screen.
 */
export function findPage(path) {
  const { nodes, exact } = findTrail(SITEMAP, readPath(path));
  return { nodes, found: exact && screenOf(nodes.at(-1).id) !== undefined };
}

/** Returns the labels of the trail of a path. */
export function trailLabels(path) {
  const { nodes, found } = findPage(path);
  const labels = nodes.map((node) => node.label);
  return found ? labels : [...labels, NOT_FOUND_LABEL];
}
