/** The shell view. It writes the top bar, the breadcrumb, the open screen and the footer. */
import { crumb, tab } from '#wayfinder';
import { render as renderBilling } from '../screens/billing.js';
import { render as renderContact } from '../screens/contact.js';
import { render as renderGuides } from '../screens/guides.js';
import { render as renderHome } from '../screens/home.js';
import { render as renderInstall } from '../screens/install.js';
import { render as renderNotFound } from '../screens/not-found.js';
import { render as renderStatus } from '../screens/status.js';
import { SITEMAP } from './sitemap.js';
import { trailOf } from './trail.js';

/** The render function of each screen, by the id of its sitemap node. */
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
  const open = nodes[nodes.length - 1];
  const section = exact ? nodes[1] : undefined;
  const tabs = SITEMAP.children.map((node) => tab({ href: node.path, label: node.label, selected: node === section }));
  const labels = nodes.map((node) => ({ href: node.path, label: node.label }));
  if (!exact) labels.push({ href: '', label: 'Not found' });
  const crumbs = labels.map((item, index) => crumb({ ...item, last: index === labels.length - 1 }));
  const screen = exact ? SCREENS[open.id]() : renderNotFound();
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
