/** The shell view. It holds the top bar, the breadcrumb trail, the open screen and the footer. */
import { crumb, tab } from '#wayfinder';

import { NOT_FOUND_SCREEN, SCREENS } from './screens.js';
import { SITEMAP } from './sitemap.js';
import { resolveTrail } from './trail.js';

/** Returns the HTML of the shell for a path. */
export function renderShell(path) {
  const { nodes, screen, crumbs } = resolveTrail(path);
  const section = nodes[1];
  const tabs = (SITEMAP.children ?? []).map((node) => tab({ href: node.path, label: node.label, selected: node === section }));
  const items = crumbs.map((item, index) => crumb({ ...item, last: index === crumbs.length - 1 }));
  const view = screen === null ? NOT_FOUND_SCREEN : SCREENS.get(screen);
  return [
    '<div class="app">',
    '  <header class="topbar">',
    '    <a class="topbar__brand" href="/">Beacon Help</a>',
    '    <nav class="topbar__tabs" aria-label="Sections">',
    ...tabs.map((item) => `      ${item}`),
    '    </nav>',
    '  </header>',
    '  <nav class="trail" aria-label="Breadcrumb">',
    '    <ol class="trail__list">',
    ...items.map((item) => `      ${item}`),
    '    </ol>',
    '  </nav>',
    `  <main class="app__main" id="content">${view.render()}</main>`,
    '  <footer class="app__footer">Beacon Help</footer>',
    '</div>',
  ].join('\n');
}
