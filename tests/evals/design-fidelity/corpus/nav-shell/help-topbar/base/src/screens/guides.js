/** The Guides screen. It lists each guide with its summary. */
import { SITEMAP } from '../app/sitemap.js';

/** The summary of each guide, by the id of its sitemap node. */
export const GUIDE_SUMMARIES = {
  install: 'Set up Beacon on your own server.',
  billing: 'Plans, invoices and receipts.',
};

/** Returns the HTML of the screen. */
export function render() {
  const guides = SITEMAP.children.find((node) => node.id === 'guides').children;
  const entries = guides.map((guide) => `<li><a href="${guide.path}">${guide.label}</a> <span>${GUIDE_SUMMARIES[guide.id]}</span></li>`);
  return `<h1>Guides</h1><ul class="guide-list">${entries.join('')}</ul>`;
}
