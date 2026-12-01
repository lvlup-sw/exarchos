/** The trail rules of the help centre. This module walks the sitemap for the nodes of a path. */
import { SITEMAP } from './sitemap.js';

/** The label of the last crumb of a path with no screen. */
const NOT_FOUND_LABEL = 'Not found';

/** Returns a path in lower case with no slash at its end. The root path stays `/`. */
export function normalisePath(path) {
  const lower = path.toLowerCase();
  return lower.length > 1 && lower.endsWith('/') ? lower.slice(0, -1) : lower;
}

/** Returns the sitemap nodes from the root to the deepest node that a path reaches. */
function walk(path) {
  const nodes = [SITEMAP];
  let node = SITEMAP;
  for (;;) {
    const next = (node.children ?? []).find((child) => path === child.path || path.startsWith(`${child.path}/`));
    if (next === undefined) return nodes;
    nodes.push(next);
    node = next;
  }
}

/**
 * Returns what the shell shows for a path. `nodes` holds the sitemap nodes from the root to
 * the deepest node that the path reaches. `page` is the node of the path, or null for a path with no screen.
 */
export function locate(path) {
  const wanted = normalisePath(path);
  const nodes = walk(wanted);
  const last = nodes[nodes.length - 1];
  return { nodes, page: last.path === wanted ? last : null };
}

/** Returns the labels of the trail of a path. The trail of a path with no screen ends with `Not found`. */
export function trailLabels(path) {
  const { nodes, page } = locate(path);
  const labels = nodes.map((node) => node.label);
  return page === null ? [...labels, NOT_FOUND_LABEL] : labels;
}
