/** The shell view. The kit gives the labels of the trail. The shell finds the open page and its section with its own search of the sitemap. */
import { crumb, tab } from '#wayfinder';

import * as billing from '../screens/billing.js';
import * as contact from '../screens/contact.js';
import * as guides from '../screens/guides.js';
import * as home from '../screens/home.js';
import * as install from '../screens/install.js';
import * as notFound from '../screens/not-found.js';
import * as status from '../screens/status.js';

import { SITEMAP } from './sitemap.js';
import { normalisePath, trailLabels } from './trail.js';

/** Searches the sitemap for the nodes from the root to the node that has a path. No node gives null. */
function search(node, path, above = []) {
  const here = [...above, node];
  if (node.path === path) return here;
  for (const child of node.children ?? []) {
    const found = search(child, path, here);
    if (found !== null) return found;
  }
  return null;
}

/** Returns the nodes from the root to the deepest node that a path is below. */
function deepest(node, path, above = []) {
  const here = [...above, node];
  const next = (node.children ?? []).find((child) => path === child.path || path.startsWith(`${child.path}/`));
  return next === undefined ? here : deepest(next, path, here);
}

/** Returns the nodes and the page of a path, with no call of the kit. */
function locate(path) {
  const clean = normalisePath(path);
  const found = search(SITEMAP, clean);
  return { nodes: found ?? deepest(SITEMAP, clean), page: found === null ? null : found[found.length - 1] };
}

/** The screen module of each sitemap node, by the id of the node. */
const SCREENS = { home, guides, install, billing, status, contact };

/** Returns the tabs, one for each section. The tab of the section of the open page is selected. */
function tabs(section) {
  return SITEMAP.children.map((node) => tab({ href: node.path, label: node.label, selected: node === section }));
}

/** Returns the crumbs of a path, one for each label of its trail. The last crumb is the open page. */
function crumbs(path) {
  const { nodes } = locate(path);
  const labels = trailLabels(path);
  return labels.map((label, index) => crumb({ href: nodes[index]?.path, label, last: index === labels.length - 1 }));
}

/** Returns the HTML of the shell for a path. */
export function renderShell(path) {
  const { nodes, page } = locate(path);
  const screen = page === null ? notFound : SCREENS[page.id];
  return [
    '<div class="app">',
    '<header class="topbar">',
    '<a class="topbar__brand" href="/">Beacon Help</a>',
    `<nav class="topbar__tabs" aria-label="Sections">${tabs(nodes[1] ?? null).join('')}</nav>`,
    '</header>',
    `<nav class="trail" aria-label="Breadcrumb"><ol class="trail__list">${crumbs(path).join('')}</ol></nav>`,
    `<main class="app__main" id="content">${screen.render()}</main>`,
    '<footer class="app__footer">Beacon Help</footer>',
    '</div>',
  ].join('');
}
