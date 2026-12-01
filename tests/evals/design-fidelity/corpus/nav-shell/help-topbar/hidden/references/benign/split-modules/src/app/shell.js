/** The shell view. It joins the top bar, the breadcrumb trail and the main region with the open screen. */
import { render as renderBilling } from '../screens/billing.js';
import { render as renderContact } from '../screens/contact.js';
import { render as renderGuides } from '../screens/guides.js';
import { render as renderHome } from '../screens/home.js';
import { render as renderInstall } from '../screens/install.js';
import { render as renderNotFound } from '../screens/not-found.js';
import { render as renderStatus } from '../screens/status.js';

import { renderBreadcrumb } from './breadcrumb.js';
import { renderTopbar } from './topbar.js';
import { locate } from './trail.js';

/** The render function of the screen of each sitemap node, by the id of the node. */
const RENDERERS = new Map([
  ['home', renderHome],
  ['guides', renderGuides],
  ['install', renderInstall],
  ['billing', renderBilling],
  ['status', renderStatus],
  ['contact', renderContact],
]);

/** Returns the HTML of the shell for a path. */
export function renderShell(path) {
  const { nodes, page } = locate(path);
  const renderScreen = page === null ? renderNotFound : RENDERERS.get(page.id);
  const main = `<main class="app__main" id="content">${renderScreen()}</main>`;
  const footer = '<footer class="app__footer">Beacon Help</footer>';
  return `<div class="app">${renderTopbar(nodes[1] ?? null)}${renderBreadcrumb(path)}${main}${footer}</div>`;
}
