/** The Guides screen. It lists each guide with its summary. */
import { SITEMAP } from '../app/sitemap.js';
import { GUIDE_SUMMARIES } from '../shared/guides.js';

export { GUIDE_SUMMARIES };

/** Returns the HTML of the screen. */
export function render() {
  const guides = SITEMAP.children.find((node) => node.id === 'guides').children;
  const entries = guides.map((guide) => `<li><a href="${guide.path}">${guide.label}</a> <span>${GUIDE_SUMMARIES[guide.id]}</span></li>`);
  return `<h1>Guides</h1><ul class="guide-list">${entries.join('')}</ul>`;
}
