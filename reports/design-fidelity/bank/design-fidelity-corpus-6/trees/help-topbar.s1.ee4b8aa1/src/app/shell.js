/** The shell view. It wraps the screen of a path in the top bar, the trail and the footer. */
import { crumb, tab } from '#wayfinder';
import { SITEMAP } from './sitemap.js';
import { NOT_FOUND_LABEL, trailOf } from './trail.js';
import * as billing from '../screens/billing.js';
import * as contact from '../screens/contact.js';
import * as guides from '../screens/guides.js';
import * as home from '../screens/home.js';
import * as install from '../screens/install.js';
import * as notFound from '../screens/not-found.js';
import * as status from '../screens/status.js';

/** The screen module of each sitemap node, by id. */
const SCREENS = { home, guides, install, billing, status, contact };

/** Returns the HTML of the shell for a path. */
export function renderShell(path) {
  const { nodes, exact } = trailOf(path);
  const section = exact ? nodes[1] : undefined;
  const node = nodes[nodes.length - 1];
  const screen = exact ? SCREENS[node.id] : notFound;

  const tabs = SITEMAP.children.map((child) => tab({ href: child.path, label: child.label, selected: child === section }));
  const crumbs = nodes.map((item, index) => crumb({ href: item.path, label: item.label, last: exact && index === nodes.length - 1 }));
  if (!exact) crumbs.push(crumb({ href: '', label: NOT_FOUND_LABEL, last: true }));

  return [
    '<div class="app">',
    '<header class="topbar">',
    `<a class="topbar__brand" href="${SITEMAP.path}">Beacon Help</a>`,
    `<nav class="topbar__tabs" aria-label="Sections">${tabs.join('')}</nav>`,
    '</header>',
    `<nav class="trail" aria-label="Breadcrumb"><ol class="trail__list">${crumbs.join('')}</ol></nav>`,
    `<main class="app__main" id="content">${screen.render()}</main>`,
    '<footer class="app__footer">Beacon Help</footer>',
    '</div>',
  ].join('');
}
