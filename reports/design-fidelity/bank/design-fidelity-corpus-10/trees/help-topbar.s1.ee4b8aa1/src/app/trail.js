/** The trail rules of the help centre. They turn a path into the trail of the shell. */
import { findTrail } from '#wayfinder';
import { SITEMAP } from './sitemap.js';

/** The label of the last crumb of a path with no screen. */
const NOT_FOUND_LABEL = 'Not found';

/** Returns the path in lower case with no slash at its end. */
export function normalizePath(path) {
  const lower = String(path).toLowerCase().replace(/\/+$/, '');
  return lower === '' ? '/' : lower;
}

/** Returns the trail of a path: the sitemap nodes, and if the path has a screen. */
export function trailOf(path) {
  const normal = normalizePath(path);
  const { nodes, exact } = findTrail(SITEMAP, normal);
  return { path: normal, nodes, exact };
}

/** Returns the labels of the trail of a path. */
export function trailLabels(path) {
  const { nodes, exact } = trailOf(path);
  const labels = nodes.map((node) => node.label);
  return exact ? labels : [...labels, NOT_FOUND_LABEL];
}

export { NOT_FOUND_LABEL };
