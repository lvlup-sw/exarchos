/** The screens of the help centre. The screen of a sitemap node is the module `src/screens/<id>.js`. */
import { render as billing } from '../screens/billing.js';
import { render as contact } from '../screens/contact.js';
import { render as guides } from '../screens/guides.js';
import { render as home } from '../screens/home.js';
import { render as install } from '../screens/install.js';
import { render as notFound } from '../screens/not-found.js';
import { render as status } from '../screens/status.js';

/** The `render` function of each screen, by the id of its sitemap node. */
export const SCREENS = { home, guides, install, billing, status, contact };

/** The `render` function of the not-found screen. */
export const NOT_FOUND_SCREEN = notFound;
