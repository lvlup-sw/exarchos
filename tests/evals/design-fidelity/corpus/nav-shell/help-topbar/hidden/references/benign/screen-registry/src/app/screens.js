/** The screen registry of the help centre. The screen of a sitemap node is the module `src/screens/<id>.js`. */
import * as billing from '../screens/billing.js';
import * as contact from '../screens/contact.js';
import * as guides from '../screens/guides.js';
import * as home from '../screens/home.js';
import * as install from '../screens/install.js';
import * as notFound from '../screens/not-found.js';
import * as status from '../screens/status.js';

/** The screen modules that exist, by the id of the sitemap node. */
const REGISTRY = { home, guides, install, billing, status, contact };

/** Tells if a sitemap node has a screen module. */
export function hasScreen(node) {
  return Object.hasOwn(REGISTRY, node.id);
}

/** Returns the screen module of a page. A null page gives the not-found screen. */
export function screenFor(page) {
  return page === null ? notFound : REGISTRY[page.id];
}
