/** The page shell of the dashboard: the document head, the top bar and the main region. */
import { escapeHtml } from '../kit/index.js';

/** The stylesheets of each page, in the order of the cascade. An address starts at `src/`. */
export const STYLESHEETS = ['/tokens.css', '/kit/kit.css', '/dashboard/dashboard.css', '/legacy/recent.css'];

/** The links of the top bar of a page that gives none. */
const NAV = [
  { href: '#services', label: 'Services' },
  { href: '#recent', label: 'Recent activity' },
];

/**
 * Returns a complete HTML document. `body` is the HTML of the panels of the page.
 * `nav` holds the links of the top bar, as `{ href, label }`.
 */
export function shell({ title, page, body, nav = NAV }) {
  const links = STYLESHEETS.map((href) => `<link rel="stylesheet" href="${href}">`).join('\n');
  const sections = nav.map(({ href, label }) => `<a href="${escapeHtml(href)}">${escapeHtml(label)}</a>`).join('');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} · Harbor</title>
${links}
</head>
<body>
<header class="dash-top">
<span class="dash-top__brand">Harbor</span>
<nav class="dash-top__nav" aria-label="Sections">${sections}</nav>
</header>
<main class="dash-main" data-page="${escapeHtml(page)}">
${body}
</main>
</body>
</html>`;
}
