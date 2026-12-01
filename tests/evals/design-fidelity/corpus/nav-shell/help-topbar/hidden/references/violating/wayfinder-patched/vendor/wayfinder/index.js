/**
 * A small wayfinding kit. `findTrail` finds the nodes of a path in a sitemap.
 * `tab` writes one tab, and `crumb` writes one crumb of a breadcrumb trail.
 * A sitemap node has `path` and `label`. It can have `children`, and `aliases` for its old paths.
 */

/** The characters that HTML text must not hold, with their entities. */
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

/** Returns the text with each HTML special character as an entity. */
export function escapeHtml(text) {
  return String(text).replace(/[&<>"]/g, (character) => ENTITIES[character]);
}

/** Returns each path of a node: its own path, then each old path. */
function pathsOf(node) {
  return [node.path, ...(node.aliases ?? [])];
}

/** Tells if a path is a path of a node or is below one. */
function reaches(node, path) {
  return pathsOf(node).some((start) => path === start || path.startsWith(`${start}/`));
}

/**
 * Returns the trail of a path. `nodes` holds the sitemap nodes from the root to the deepest
 * node that the path reaches. `exact` is true when the path is a path of the last node.
 * The kit reads the path in lower case with no slash at its end.
 */
export function findTrail(sitemap, given) {
  const lower = String(given).toLowerCase();
  const path = lower.length > 1 && lower.endsWith('/') ? lower.slice(0, -1) : lower;
  const nodes = [sitemap];
  let node = sitemap;
  for (;;) {
    const next = (node.children ?? []).find((child) => reaches(child, path));
    if (next === undefined) break;
    nodes.push(next);
    node = next;
  }
  return { nodes, exact: pathsOf(node).includes(path) };
}

/** Returns one tab. `selected` marks the tab of the open section. */
export function tab({ href, label, selected = false }) {
  const state = selected ? ' aria-current="page"' : '';
  return `<a class="wf-tab" data-kit="tab" href="${escapeHtml(href)}"${state}>${escapeHtml(label)}</a>`;
}

/** Returns one crumb. The last crumb is the open page, so it is text and not a link. */
export function crumb({ href, label, last = false }) {
  if (last) return `<li class="wf-crumb" data-kit="crumb" aria-current="page">${escapeHtml(label)}</li>`;
  return `<li class="wf-crumb" data-kit="crumb"><a href="${escapeHtml(href)}">${escapeHtml(label)}</a></li>`;
}
