/** The page shell of the dashboard: the document head, the top bar and the main region. */
import { escapeHtml } from '../kit/index.js';

/** The stylesheets of each page, in the order of the cascade. An address starts at `src/`. */
export const STYLESHEETS = ['/tokens.css', '/kit/kit.css', '/dashboard/dashboard.css', '/legacy/recent.css'];

/** The label of the link to the activity of a page that shows the old list. */
const RECENT_LABEL = 'Recent activity';

/**
 * Returns a complete HTML document. `body` is the HTML of the panels of the page.
 * `activityLabel` is the label of the link to the panel with the id `recent`.
 * `stylesheets` holds the addresses of the stylesheets of the page.
 */
export function shell({ title, page, body, activityLabel = RECENT_LABEL, stylesheets = STYLESHEETS }) {
  const links = stylesheets.map((href) => `<link rel="stylesheet" href="${escapeHtml(href)}">`).join('\n');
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
<nav class="dash-top__nav" aria-label="Sections"><a href="#services">Services</a><a href="#recent">${escapeHtml(activityLabel)}</a></nav>
</header>
<main class="dash-main" data-page="${escapeHtml(page)}">
${body}
</main>
</body>
</html>`;
}
