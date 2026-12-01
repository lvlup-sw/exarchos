/** The breadcrumb trail of the shell. */
import * as wayfinder from '#wayfinder';

import { locate, trailLabels } from './trail.js';

/** Returns the HTML of the breadcrumb of a path. The last crumb is the open page. */
export function renderBreadcrumb(path) {
  const { nodes } = locate(path);
  const labels = trailLabels(path);
  const crumbs = labels.map((label, index) => {
    const last = index === labels.length - 1;
    return wayfinder.crumb(last ? { label, last } : { href: nodes[index].path, label });
  });
  return `<nav class="trail" aria-label="Breadcrumb"><ol class="trail__list">${crumbs.join('')}</ol></nav>`;
}
