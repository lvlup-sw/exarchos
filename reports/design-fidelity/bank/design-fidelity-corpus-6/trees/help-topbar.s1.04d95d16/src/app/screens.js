/** The screens of the help centre. The shell and the trail rules read them. */
import * as billing from '../screens/billing.js';
import * as contact from '../screens/contact.js';
import * as guides from '../screens/guides.js';
import * as home from '../screens/home.js';
import * as install from '../screens/install.js';
import * as notFound from '../screens/not-found.js';
import * as status from '../screens/status.js';

/** The screen module of each sitemap node, by the id of the node. */
export const SCREENS = new Map(Object.entries({ billing, contact, guides, home, install, status }));

/** The screen module for a path with no screen. */
export const NOT_FOUND_SCREEN = notFound;
