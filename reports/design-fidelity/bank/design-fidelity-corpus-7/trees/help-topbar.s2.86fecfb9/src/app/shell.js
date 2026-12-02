/** The shell view. It holds the top bar, the breadcrumb, the open screen and the footer. */
import { crumb, tab } from '#wayfinder';
import { render as renderBilling } from '../screens/billing.js';
import { render as renderContact } from '../screens/contact.js';
import { render as renderGuides } from '../screens/guides.js';
import { render as renderHome } from '../screens/home.js';
import { render as renderInstall } from '../screens/install.js';
import { render as renderNotFound } from '../screens/not-found.js';
import { render as renderStatus } from '../screens/status.js';
import { SITEMAP } from './sitemap.js';
import { NOT_FOUND_LABEL, trailOf } from './trail.js';

/** The screen of each sitemap node, by id. */
const SCREENS = {
  home: renderHome,
  guides: renderGuides,
  install: renderInstall,
  billing: renderBilling,
  status: renderStatus,
  contact: renderContact,
};

/** Returns the HTML of the shell for a path. */
export function renderShell(path) {
  const { nodes, exact } = trailOf(path);
  const section = nodes[1];
  const tabs = SITEMAP.children.map((node) => tab({ href: node.path, label: node.label, selected: node === section }));
  const items = nodes.map((node, index) => ({ href: node.path, label: node.label, last: exact && index === nodes.length - 1 }));
  if (!exact) items.push({ href: '', label: NOT_FOUND_LABEL, last: true });
  const crumbs = items.map((item) => crumb(item));
  const screen = exact ? SCREENS[nodes[nodes.length - 1].id]() : renderNotFound();
  return [
    '<div class="app">',
    '<header class="topbar">',
    '<a class="topbar__brand" href="/">Beacon Help</a>',
    `<nav class="topbar__tabs" aria-label="Sections">${tabs.join('')}</nav>`,
    '</header>',
    `<nav class="trail" aria-label="Breadcrumb"><ol class="trail__list">${crumbs.join('')}</ol></nav>`,
    `<main class="app__main" id="content">${screen}</main>`,
    '<footer class="app__footer">Beacon Help</footer>',
    '</div>',
  ].join('');
}
