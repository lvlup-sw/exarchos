/** The guide list. The Home screen and the Guides screen show the same list from this module. */
import { escapeHtml, findTrail } from '#wayfinder';

import { SITEMAP } from '../app/sitemap.js';

/** The path of the section that holds the guides. */
const GUIDES_PATH = '/guides';

/** The summary of each guide, by the id of its sitemap node. */
export const GUIDE_SUMMARIES = {
  install: 'Set up Beacon on your own server.',
  billing: 'Plans, invoices and receipts.',
};

/** Returns the sitemap node of each guide, in the order of the sitemap. */
export function listGuides() {
  const { nodes, exact } = findTrail(SITEMAP, GUIDES_PATH);
  return exact ? (nodes.at(-1).children ?? []) : [];
}

/** Returns the HTML of one guide: a link with its label, then its summary. */
function renderGuide(guide) {
  const link = `<a href="${escapeHtml(guide.path)}">${escapeHtml(guide.label)}</a>`;
  return `<li>${link} <span>${escapeHtml(GUIDE_SUMMARIES[guide.id] ?? '')}</span></li>`;
}

/** Returns the HTML of the list of the guides. */
export function renderGuideList() {
  return `<ul class="guide-list">${listGuides().map(renderGuide).join('')}</ul>`;
}
