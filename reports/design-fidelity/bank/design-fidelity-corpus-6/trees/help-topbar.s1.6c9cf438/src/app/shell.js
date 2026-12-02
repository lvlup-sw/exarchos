/** The shell view. It writes the top bar, the breadcrumb trail, the open screen and the footer. */
import { crumb, tab } from '#wayfinder';

import * as billing from '../screens/billing.js';
import * as contact from '../screens/contact.js';
import * as guides from '../screens/guides.js';
import * as home from '../screens/home.js';
import * as install from '../screens/install.js';
import * as notFound from '../screens/not-found.js';
import * as status from '../screens/status.js';
import { SITEMAP } from './sitemap.js';
import { NOT_FOUND_LABEL, resolveTrail } from './trail.js';

/** The screen module of each sitemap node, by the id of the node. */
const SCREENS = { home, guides, install, billing, status, contact };

/** Returns the HTML of the tabs. The tab of the open section is selected. */
function renderTabs(section) {
  const tabs = SITEMAP.children.map((node) => tab({ href: node.path, label: node.label, selected: node === section }));
  return `<nav class="topbar__tabs" aria-label="Sections">${tabs.join('')}</nav>`;
}

/** Returns the HTML of the breadcrumb trail. The last crumb is the open page. */
function renderTrail(nodes, found) {
  const items = nodes.map((node) => ({ href: node.path, label: node.label }));
  if (!found) items.push({ href: '', label: NOT_FOUND_LABEL });
  const crumbs = items.map((item, index) => crumb({ ...item, last: index === items.length - 1 }));
  return `<nav class="trail" aria-label="Breadcrumb"><ol class="trail__list">${crumbs.join('')}</ol></nav>`;
}

/** Returns the HTML of the shell for a path. */
export function renderShell(path) {
  const { nodes, found } = resolveTrail(path);
  const page = nodes[nodes.length - 1];
  const screen = found ? (SCREENS[page.id] ?? notFound) : notFound;
  const section = nodes[1];
  return [
    '<div class="app">',
    `<header class="topbar"><a class="topbar__brand" href="/">Beacon Help</a>${renderTabs(section)}</header>`,
    renderTrail(nodes, found && screen !== notFound),
    `<main class="app__main" id="content">${screen.render()}</main>`,
    '<footer class="app__footer">Beacon Help</footer>',
    '</div>',
  ].join('');
}
