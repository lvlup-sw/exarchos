/** The guide list. The Guides screen and the Home screen share it. */
import { escapeHtml } from '#wayfinder';

import { SITEMAP } from '../app/sitemap.js';

/** The summary of each guide, by the id of its sitemap node. */
export const GUIDE_SUMMARIES = {
  install: 'Set up Beacon on your own server.',
  billing: 'Plans, invoices and receipts.',
};

/** Returns the sitemap node of each guide, in the order of the sitemap. */
export function guideNodes() {
  const section = (SITEMAP.children ?? []).find((node) => node.id === 'guides');
  return section?.children ?? [];
}

/** Returns the HTML of the guide list: a link to each guide with its label, and its summary. */
export function renderGuideList() {
  const entries = guideNodes().map((guide) => {
    const summary = GUIDE_SUMMARIES[guide.id] ?? '';
    return `<li><a href="${escapeHtml(guide.path)}">${escapeHtml(guide.label)}</a> <span>${escapeHtml(summary)}</span></li>`;
  });
  return `<ul class="guide-list">${entries.join('')}</ul>`;
}
