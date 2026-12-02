/** The screens of the help centre. The shell reads the screen of a sitemap node from this module. */
import * as billing from '../screens/billing.js';
import * as contact from '../screens/contact.js';
import * as guides from '../screens/guides.js';
import * as home from '../screens/home.js';
import * as install from '../screens/install.js';
import * as notFound from '../screens/not-found.js';
import * as status from '../screens/status.js';

/** The screen module of each sitemap node, by the id of the node. */
const SCREENS = new Map(Object.entries({ home, guides, install, billing, status, contact }));

/** Returns the screen module of a sitemap node, or `undefined` when the node has no screen. */
export function screenOf(id) {
  return SCREENS.get(id);
}

/** The screen that the shell shows for a path with no screen. */
export const NOT_FOUND_SCREEN = notFound;
