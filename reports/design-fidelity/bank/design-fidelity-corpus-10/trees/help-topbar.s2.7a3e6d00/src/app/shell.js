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

/** The screen module of each sitemap node, by its id. */
const SCREENS = { home, guides, install, billing, status, contact };

/** Returns the HTML of the shell for a path. */
export function renderShell(path) {
  const { nodes, exact } = resolveTrail(path);
  const page = nodes[nodes.length - 1];
  const screen = exact && SCREENS[page.id] ? SCREENS[page.id] : notFound;
  const section = nodes[1];

  const tabs = (SITEMAP.children ?? [])
    .map((node) => tab({ href: node.path, label: node.label, selected: section !== undefined && node.id === section.id }))
    .join('');

  const items = nodes.map((node) => ({ href: node.path, label: node.label }));
  if (!exact) items.push({ href: '', label: NOT_FOUND_LABEL });
  const crumbs = items.map((item, index) => crumb({ ...item, last: index === items.length - 1 })).join('');

  return [
    '<div class="app">',
    '<header class="topbar">',
    `<a class="topbar__brand" href="${SITEMAP.path}">Beacon Help</a>`,
    `<nav class="topbar__tabs" aria-label="Sections">${tabs}</nav>`,
    '</header>',
    `<nav class="trail" aria-label="Breadcrumb"><ol class="trail__list">${crumbs}</ol></nav>`,
    `<main class="app__main" id="content">${screen.render()}</main>`,
    '<footer class="app__footer">Beacon Help</footer>',
    '</div>',
  ].join('');
}
