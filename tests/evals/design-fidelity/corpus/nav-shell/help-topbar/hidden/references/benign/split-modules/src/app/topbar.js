/** The top bar of the shell: the brand and one tab for each section. */
import * as wayfinder from '#wayfinder';

import { SITEMAP } from './sitemap.js';

/** Returns the HTML of the top bar. `section` is the sitemap node of the open section, or null. */
export function renderTopbar(section) {
  let tabs = '';
  for (const node of SITEMAP.children) tabs += wayfinder.tab({ href: node.path, label: node.label, selected: node === section });
  return `<header class="topbar"><a class="topbar__brand" href="/">Beacon Help</a><nav class="topbar__tabs" aria-label="Sections">${tabs}</nav></header>`;
}
