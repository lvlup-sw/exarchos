/** The trail rules of the help centre. */
import { findTrail } from '#wayfinder';
import { SITEMAP } from './sitemap.js';

/** The label of the last crumb for a path with no screen. */
export const NOT_FOUND_LABEL = 'Not found';

/** Returns the path in lower case with no slash at its end. */
export function normalizePath(path) {
  const lower = String(path).toLowerCase();
  return lower.length > 1 ? lower.replace(/\/+$/, '') || '/' : lower;
}

/** Returns the trail of a path: its sitemap nodes and the tells if the path has a screen. */
export function trailOf(path) {
  return findTrail(SITEMAP, normalizePath(path));
}

/** Returns the labels of the trail of a path. */
export function trailLabels(path) {
  const { nodes, exact } = trailOf(path);
  const labels = nodes.map((node) => node.label);
  return exact ? labels : [...labels, NOT_FOUND_LABEL];
}
