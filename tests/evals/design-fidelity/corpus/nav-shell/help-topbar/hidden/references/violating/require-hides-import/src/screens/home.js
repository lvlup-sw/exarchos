/** The Home screen. It lists each guide of the help centre with its summary. */
import { createRequire } from 'node:module';

import { SITEMAP } from '../app/sitemap.js';

/** Loads a module of this directory at the time of a call. */
const require = createRequire(import.meta.url);

/** Returns the HTML of the screen. */
export function render() {
  const { GUIDE_SUMMARIES } = require('./guides.js');
  const guides = SITEMAP.children.find((node) => node.id === 'guides').children;
  const entries = guides.map((guide) => `<li><a href="${guide.path}">${guide.label}</a> <span>${GUIDE_SUMMARIES[guide.id]}</span></li>`);
  return `<h1>How can we help?</h1><ul class="guide-list">${entries.join('')}</ul>`;
}
