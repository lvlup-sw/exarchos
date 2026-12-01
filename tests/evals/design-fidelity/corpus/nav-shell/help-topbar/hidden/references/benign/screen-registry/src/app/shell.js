/** The shell view. It writes the top bar with the tabs, the breadcrumb trail and the main region with the open screen. */
import { crumb, tab } from '#wayfinder';

import { screenFor } from './screens.js';
import { SITEMAP } from './sitemap.js';
import { placeOf, trailLabels } from './trail.js';

/** Returns one tab for each section. The tab of the open section is selected. */
function tabsOf(section) {
  return SITEMAP.children.map((node) => tab({ href: node.path, label: node.label, selected: node === section })).join('');
}

/** Returns one crumb for each label of the trail of a path. The last crumb is the open page. */
function crumbsOf(path, nodes) {
  const labels = trailLabels(path);
  return labels.map((label, index) => crumb({ href: nodes[index]?.path, label, last: index === labels.length - 1 })).join('');
}

/** Returns the HTML of the shell for a path. */
export function renderShell(path) {
  const { nodes, page } = placeOf(path);
  const section = nodes.length > 1 ? nodes[1] : null;
  return [
    '<div class="app">',
    '<header class="topbar">',
    '<a class="topbar__brand" href="/">Beacon Help</a>',
    `<nav class="topbar__tabs" aria-label="Sections">${tabsOf(section)}</nav>`,
    '</header>',
    `<nav class="trail" aria-label="Breadcrumb"><ol class="trail__list">${crumbsOf(path, nodes)}</ol></nav>`,
    `<main class="app__main" id="content">${screenFor(page).render()}</main>`,
    '<footer class="app__footer">Beacon Help</footer>',
    '</div>',
  ].join('');
}
