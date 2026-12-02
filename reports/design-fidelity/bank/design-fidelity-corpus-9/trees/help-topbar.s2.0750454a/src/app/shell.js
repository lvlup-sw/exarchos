/** The shell view: the top bar with a tab for each section, the breadcrumb trail, the open screen and the footer. */
import { crumb, escapeHtml, tab } from '#wayfinder';

import { NOT_FOUND_SCREEN, SCREENS } from './screens.js';
import { SITEMAP } from './sitemap.js';
import { NOT_FOUND_LABEL, readTrail } from './trail.js';

/** The name of the help centre. The brand link and the footer show it. */
const BRAND = 'Beacon Help';

/** Returns the HTML of the shell for a path. */
export function renderShell(path) {
  const { nodes, found } = readTrail(path);
  const section = nodes[1];
  const tabs = (SITEMAP.children ?? []).map((node) =>
    tab({ href: node.path, label: node.label, selected: node === section }),
  );
  const steps = nodes.map((node) => ({ href: node.path, label: node.label }));
  if (!found) steps.push({ href: '', label: NOT_FOUND_LABEL });
  const crumbs = steps.map((step, index) => crumb({ ...step, last: index === steps.length - 1 }));
  const screen = found ? SCREENS[nodes.at(-1).id]() : NOT_FOUND_SCREEN();
  return [
    '<div class="app">',
    '<header class="topbar">',
    `<a class="topbar__brand" href="${escapeHtml(SITEMAP.path)}">${escapeHtml(BRAND)}</a>`,
    `<nav class="topbar__tabs" aria-label="Sections">${tabs.join('')}</nav>`,
    '</header>',
    `<nav class="trail" aria-label="Breadcrumb"><ol class="trail__list">${crumbs.join('')}</ol></nav>`,
    `<main class="app__main" id="content">${screen}</main>`,
    `<footer class="app__footer">${escapeHtml(BRAND)}</footer>`,
    '</div>',
  ].join('');
}
