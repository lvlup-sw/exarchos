/** The Home screen. It lists each guide of the help centre with its summary. */
import { SITEMAP } from '../app/sitemap.js';
import { GUIDE_SUMMARIES } from '../shared/guide-summaries.js';

/** Returns the HTML of the screen. */
export function render() {
  const guides = SITEMAP.children.find((node) => node.id === 'guides').children;
  const entries = guides.map((guide) => `<li><a href="${guide.path}">${guide.label}</a> <span>${GUIDE_SUMMARIES[guide.id]}</span></li>`);
  return `<h1>How can we help?</h1><ul class="guide-list">${entries.join('')}</ul>`;
}
