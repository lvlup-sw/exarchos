/** The HTML of each screen of the help centre. The shell writes each screen here and loads no screen module. */
import { GUIDE_SUMMARIES } from '../shared/guide-summaries.js';

import { SITEMAP } from './sitemap.js';

/** The HTML of each screen with fixed text, by the id of its sitemap node. */
const FIXED = {
  install: '<h1>Install Beacon</h1><p>Run the installer on your server.</p>',
  billing: '<h1>Billing</h1><p>Each invoice goes out on the first day of the month.</p>',
  status: '<h1>Status</h1><p>All systems work.</p>',
  contact: '<h1>Contact</h1><p>Write to the support team.</p>',
};

/** Returns the list of the guides, each with its summary. */
function guideList() {
  const guides = SITEMAP.children.find((node) => node.id === 'guides').children;
  const entries = guides.map((guide) => `<li><a href="${guide.path}">${guide.label}</a> <span>${GUIDE_SUMMARIES[guide.id]}</span></li>`);
  return `<ul class="guide-list">${entries.join('')}</ul>`;
}

/** Returns the HTML of the screen of a sitemap node. A null id gives the not-found screen. */
export function screenHtml(id) {
  if (id === null) return '<h1>We cannot find that page</h1><p>Use a tab to start again.</p>';
  if (id === 'home') return `<h1>How can we help?</h1>${guideList()}`;
  if (id === 'guides') return `<h1>Guides</h1>${guideList()}`;
  return FIXED[id];
}
