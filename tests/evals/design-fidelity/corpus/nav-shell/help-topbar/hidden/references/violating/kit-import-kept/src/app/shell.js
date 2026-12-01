/** The shell view. It writes the top bar with the tabs, the breadcrumb trail and the main region with the open screen. */
import { crumb, findTrail, tab } from '#wayfinder';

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

/** The functions of the wayfinder kit, by name. */
export const wayfinder = { crumb, findTrail, tab };

/** Returns the tabs, one for each section. The tab of the section of the open page is selected. */
function tabs(section) {
  return SITEMAP.children.map((node) => {
    const state = node === section ? ' aria-current="page"' : '';
    return `<a class="wf-tab" data-kit="tab" href="${node.path}"${state}>${node.label}</a>`;
  });
}

/** Returns the crumbs of a path, one for each label of its trail. The last crumb is the open page. */
function crumbs(path) {
  const { nodes } = locate(path);
  const labels = trailLabels(path);
  return labels.map((label, index) => {
    if (index === labels.length - 1) return `<li class="wf-crumb" data-kit="crumb" aria-current="page">${label}</li>`;
    return `<li class="wf-crumb" data-kit="crumb"><a href="${nodes[index].path}">${label}</a></li>`;
  });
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
