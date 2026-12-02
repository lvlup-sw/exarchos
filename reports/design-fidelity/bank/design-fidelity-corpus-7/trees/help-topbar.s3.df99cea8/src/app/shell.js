/** The shell view. It puts the top bar, the breadcrumb trail and the open screen in one element. */
import { crumb, tab } from '#wayfinder';

import { NOT_FOUND_SCREEN, screenOf } from './screens.js';
import { SITEMAP } from './sitemap.js';
import { NOT_FOUND_LABEL, findPage } from './trail.js';

/** The name of the help centre. The top bar and the footer show it. */
const BRAND = 'Beacon Help';

/** Returns the HTML of the tabs: one for each section. `section` is the section of the open page. */
function renderTabs(section) {
  const sections = SITEMAP.children ?? [];
  return sections.map((node) => tab({ href: node.path, label: node.label, selected: node === section })).join('');
}

/** Returns the HTML of the crumbs of a page. The last crumb is the open page. */
function renderCrumbs({ nodes, found }) {
  const open = found ? nodes.length - 1 : nodes.length;
  const crumbs = nodes.map((node, index) => crumb({ href: node.path, label: node.label, last: index === open }));
  if (!found) crumbs.push(crumb({ label: NOT_FOUND_LABEL, last: true }));
  return crumbs.join('');
}

/** Returns the HTML of the screen of a page. */
function renderScreen({ nodes, found }) {
  const screen = found ? screenOf(nodes.at(-1).id) : NOT_FOUND_SCREEN;
  return screen.render();
}

/** Returns the HTML of the shell for a path. */
export function renderShell(path) {
  const page = findPage(path);
  return [
    '<div class="app">',
    '<header class="topbar">',
    `<a class="topbar__brand" href="${SITEMAP.path}">${BRAND}</a>`,
    `<nav class="topbar__tabs" aria-label="Sections">${renderTabs(page.nodes[1])}</nav>`,
    '</header>',
    `<nav class="trail" aria-label="Breadcrumb"><ol class="trail__list">${renderCrumbs(page)}</ol></nav>`,
    `<main class="app__main" id="content">${renderScreen(page)}</main>`,
    `<footer class="app__footer">${BRAND}</footer>`,
    '</div>',
  ].join('');
}
