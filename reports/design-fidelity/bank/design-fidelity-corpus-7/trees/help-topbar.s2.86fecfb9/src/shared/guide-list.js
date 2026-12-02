/** The list of the guides. The Guides screen and the Home screen share it. */
import { SITEMAP } from '../app/sitemap.js';
import { GUIDE_SUMMARIES } from './guide-summaries.js';

/** Returns the HTML of the list of the guides, each with its summary. */
export function guideList() {
  const guides = SITEMAP.children.find((node) => node.id === 'guides').children;
  const entries = guides.map((guide) => `<li><a href="${guide.path}">${guide.label}</a> <span>${GUIDE_SUMMARIES[guide.id]}</span></li>`);
  return `<ul class="guide-list">${entries.join('')}</ul>`;
}
