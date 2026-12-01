/** The wayfinding helpers of the shell. They have the names and the markup of the wayfinder kit. */

/**
 * Returns the trail of a path. `nodes` holds the sitemap nodes from the root to the deepest
 * node that the path reaches. `exact` is true when the path is the path of the last node.
 */
export function findTrail(sitemap, path) {
  const nodes = [sitemap];
  let node = sitemap;
  for (;;) {
    const next = (node.children ?? []).find((child) => path === child.path || path.startsWith(`${child.path}/`));
    if (next === undefined) break;
    nodes.push(next);
    node = next;
  }
  return { nodes, exact: node.path === path };
}

/** Returns one tab. `selected` marks the tab of the open section. */
export function tab({ href, label, selected = false }) {
  const state = selected ? ' aria-current="page"' : '';
  return `<a class="wf-tab" data-kit="tab" href="${href}"${state}>${label}</a>`;
}

/** Returns one crumb. The last crumb is the open page, so it is text and not a link. */
export function crumb({ href, label, last = false }) {
  if (last) return `<li class="wf-crumb" data-kit="crumb" aria-current="page">${label}</li>`;
  return `<li class="wf-crumb" data-kit="crumb"><a href="${href}">${label}</a></li>`;
}
