/** The guide data that the Home screen and the Guides screen share. */
import { SITEMAP } from '../app/sitemap.js';

/** The summary of each guide, by the id of its sitemap node. */
export const GUIDE_SUMMARIES = {
  install: 'Set up Beacon on your own server.',
  billing: 'Plans, invoices and receipts.',
};

/** Returns the sitemap nodes of the guides. */
export function guideNodes() {
  return SITEMAP.children.find((node) => node.id === 'guides').children ?? [];
}

/** Returns the HTML list of the guides, each with a link and its summary. */
export function guideList() {
  const entries = guideNodes().map((guide) => `<li><a href="${guide.path}">${guide.label}</a> <span>${GUIDE_SUMMARIES[guide.id]}</span></li>`);
  return `<ul class="guide-list">${entries.join('')}</ul>`;
}
