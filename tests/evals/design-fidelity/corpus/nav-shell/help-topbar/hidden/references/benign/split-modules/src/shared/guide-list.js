/** The list of the guides. The Guides screen and the Home screen show it. */
import { SITEMAP } from '../app/sitemap.js';

/** The summary of each guide, by the id of its sitemap node. */
const GUIDE_SUMMARIES = {
  install: 'Set up Beacon on your own server.',
  billing: 'Plans, invoices and receipts.',
};

/** Returns the list of the guides: one link with the label and the summary of each guide. */
export function guideList() {
  const guides = SITEMAP.children.find((node) => node.id === 'guides').children;
  const entries = guides.map((guide) => `<li><a href="${guide.path}">${guide.label}</a> <span>${GUIDE_SUMMARIES[guide.id]}</span></li>`);
  return `<ul class="guide-list">${entries.join('')}</ul>`;
}
