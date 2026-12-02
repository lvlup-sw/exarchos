/** The trail rules of the help centre. They find the page of a path and the crumbs that lead to it. */
import { findTrail } from '#wayfinder';

import { SCREENS } from './screens.js';
import { SITEMAP } from './sitemap.js';

/** The label of the last crumb of a path with no screen. */
export const NOT_FOUND_LABEL = 'Not found';

/** Returns the path in lower case with no slash at its end. The root stays `/`. */
export function normalizePath(path) {
  const page = String(path ?? '').trim().toLowerCase().replace(/\/+$/, '');
  return page === '' ? '/' : page;
}

/**
 * Returns the trail of a path. `nodes` holds the sitemap nodes that the path reaches, root first.
 * `screen` is the id of the screen of the path, or `null` when the path has no screen.
 * `crumbs` holds the `href` and the `label` of each crumb. The last crumb is the open page.
 */
export function resolveTrail(path) {
  const page = normalizePath(path);
  const { nodes, exact } = findTrail(SITEMAP, page);
  const last = nodes.at(-1);
  const screen = exact && SCREENS.has(last.id) ? last.id : null;
  const crumbs = nodes.map((node) => ({ href: node.path, label: node.label }));
  if (screen === null) crumbs.push({ href: page, label: NOT_FOUND_LABEL });
  return { page, nodes, screen, crumbs };
}

/** Returns the labels of the trail of a path. */
export function trailLabels(path) {
  return resolveTrail(path).crumbs.map((item) => item.label);
}
