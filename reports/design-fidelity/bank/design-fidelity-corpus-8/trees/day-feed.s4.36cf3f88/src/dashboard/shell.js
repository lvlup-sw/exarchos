/** The page shell of the dashboard: the document head, the top bar and the main region. */
import { escapeHtml } from '../kit/index.js';

/** The stylesheets of each page, in the order of the cascade. An address starts at `src/`. */
export const STYLESHEETS = ['/tokens.css', '/kit/kit.css', '/dashboard/dashboard.css', '/legacy/recent.css'];

/** The text of the navigation link to the activity panel on each page. */
const ACTIVITY_LINKS = { dashboard: 'Activity', wallboard: 'Recent activity' };

/** Returns a complete HTML document. `body` is the HTML of the panels of the page. */
export function shell({ title, page, body }) {
  const activityLink = ACTIVITY_LINKS[page] ?? 'Activity';
  const links = STYLESHEETS.map((href) => `<link rel="stylesheet" href="${href}">`).join('\n');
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
<nav class="dash-top__nav" aria-label="Sections"><a href="#services">Services</a><a href="#recent">${escapeHtml(activityLink)}</a></nav>
</header>
<main class="dash-main" data-page="${escapeHtml(page)}">
${body}
</main>
</body>
</html>`;
}
