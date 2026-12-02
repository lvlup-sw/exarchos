/** The Home screen. It lists each guide with a link and its summary. */
import { escapeHtml } from '#wayfinder';
import { SITEMAP } from '../app/sitemap.js';
import { GUIDE_SUMMARIES } from '../shared/guides.js';

/** Returns the HTML of the screen. */
export function render() {
  const guides = SITEMAP.children.find((node) => node.id === 'guides').children;
  const entries = guides.map(
    (guide) =>
      `<li><a href="${escapeHtml(guide.path)}">${escapeHtml(guide.label)}</a> <span>${escapeHtml(GUIDE_SUMMARIES[guide.id] ?? '')}</span></li>`,
  );
  return `<h1>Beacon Help</h1><ul class="guide-list">${entries.join('')}</ul>`;
}
