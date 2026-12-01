/**
 * The trail rules of the help centre. The wayfinder kit finds the nodes of a path. The
 * screen registry tells if the node of the path has a screen.
 */
import { findTrail } from '#wayfinder';

import { hasScreen } from './screens.js';
import { SITEMAP } from './sitemap.js';

/** Returns a path as the shell reads it: in lower case, with no slash at its end. The root stays `/`. */
function readPath(path) {
  const trimmed = path.toLowerCase().replace(/\/$/, '');
  return trimmed === '' ? '/' : trimmed;
}

/**
 * Returns the place of a path in the sitemap. `nodes` holds the nodes that the kit found,
 * from the root to the deepest node that the path reaches. `page` is the last node when the
 * path is a path of that node and the node has a screen module. Each other path has no
 * screen, and its `page` is null.
 */
export function placeOf(path) {
  const { nodes, exact } = findTrail(SITEMAP, readPath(path));
  const last = nodes[nodes.length - 1];
  return { nodes, page: exact && hasScreen(last) ? last : null };
}

/** Returns the labels of the trail of a path. The trail of a path with no screen ends with `Not found`. */
export function trailLabels(path) {
  const { nodes, page } = placeOf(path);
  const labels = nodes.map((node) => node.label);
  return page === null ? [...labels, 'Not found'] : labels;
}
