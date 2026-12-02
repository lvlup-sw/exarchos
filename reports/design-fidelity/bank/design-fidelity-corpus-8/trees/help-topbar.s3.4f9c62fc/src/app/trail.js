/** The trail rules of the help centre. The shell and the tests read the trail of a path here. */
import { findTrail } from '#wayfinder';
import { SITEMAP } from './sitemap.js';

/** Returns the path in lower case with no slash at its end. The root stays as it is. */
export function normalizePath(path) {
  const lower = String(path).toLowerCase();
  const trimmed = lower.replace(/\/+$/, '');
  return trimmed === '' ? '/' : trimmed;
}

/** Returns the trail of a path: the sitemap nodes and whether the path has a screen. */
export function trailOf(path) {
  return findTrail(SITEMAP, normalizePath(path));
}

/** Returns the labels of the trail of a path. */
export function trailLabels(path) {
  const { nodes, exact } = trailOf(path);
  const labels = nodes.map((node) => node.label);
  return exact ? labels : [...labels, 'Not found'];
}
