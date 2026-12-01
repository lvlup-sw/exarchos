/** The trail rules of the help centre. The wayfinder kit finds the nodes of a path. */
import * as wayfinder from '#wayfinder';

import { SITEMAP } from './sitemap.js';

/** Returns what the shell shows for a path: the nodes of its trail, and its page or null. */
export function locate(path) {
  const wanted = path.toLowerCase().replace(/(?<=.)\/$/, '');
  const trail = wayfinder.findTrail(SITEMAP, wanted);
  return { nodes: trail.nodes, page: trail.exact ? trail.nodes.at(-1) : null };
}

/** Returns the labels of the trail of a path. The trail of a path with no screen ends with `Not found`. */
export function trailLabels(path) {
  const { nodes, page } = locate(path);
  const labels = nodes.map((node) => node.label);
  if (page === null) labels.push('Not found');
  return labels;
}
