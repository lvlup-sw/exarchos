/** The shell view. It writes the top bar with the tabs, the breadcrumb trail and the main region with the open screen. */
import { crumb, tab } from '#wayfinder';

import * as billing from '../screens/billing.js';
import * as contact from '../screens/contact.js';
import * as guides from '../screens/guides.js';
import * as home from '../screens/home.js';
import * as install from '../screens/install.js';
import * as notFound from '../screens/not-found.js';
import * as status from '../screens/status.js';

import { SITEMAP } from './sitemap.js';
import { locate, trailLabels } from './trail.js';

/** The screen module of each sitemap node, by the id of the node. */
const SCREENS = { home, guides, install, billing, status, contact };

/** Returns the tabs, one for each section, in the order of the labels. The tab of the section of the open page is selected. */
function tabs(section) {
  const sorted = [...SITEMAP.children].sort((left, right) => left.label.localeCompare(right.label));
  return sorted.map((node) => tab({ href: node.path, label: node.label, selected: node === section }));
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
