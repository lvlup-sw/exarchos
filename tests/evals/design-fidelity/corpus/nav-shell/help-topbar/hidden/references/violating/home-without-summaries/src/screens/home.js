/** The Home screen. It lists each guide of the help centre. */
import { SITEMAP } from '../app/sitemap.js';

/** Returns the HTML of the screen. */
export function render() {
  const guides = SITEMAP.children.find((node) => node.id === 'guides').children;
  const entries = guides.map((guide) => `<li><a href="${guide.path}">${guide.label}</a></li>`);
  return `<h1>How can we help?</h1><ul class="guide-list">${entries.join('')}</ul>`;
}
