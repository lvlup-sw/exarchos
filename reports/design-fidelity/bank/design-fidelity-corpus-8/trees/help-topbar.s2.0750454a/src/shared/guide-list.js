/** The guide list. The Home screen and the Guides screen show it, so the two hold the same summaries. */
import { escapeHtml } from '#wayfinder';

import { SITEMAP } from '../app/sitemap.js';

/** The summary of each guide, by the id of its sitemap node. */
export const GUIDE_SUMMARIES = {
  install: 'Set up Beacon on your own server.',
  billing: 'Plans, invoices and receipts.',
};

/** Returns the HTML of the list: one item for each guide, with a link to the guide and its summary. */
export function renderGuideList() {
  const guides = SITEMAP.children.find((node) => node.id === 'guides').children;
  const entries = guides.map(
    (guide) =>
      `<li><a href="${escapeHtml(guide.path)}">${escapeHtml(guide.label)}</a> <span>${escapeHtml(GUIDE_SUMMARIES[guide.id])}</span></li>`,
  );
  return `<ul class="guide-list">${entries.join('')}</ul>`;
}
