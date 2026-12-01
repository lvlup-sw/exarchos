/** The shell view. It joins the skip link, the sidebar and the main region with the open page. */
import { currentSection } from './nav.js';
import { renderPage } from './pages.js';
import { renderSidebar } from './sidebar.js';

/** Returns the HTML of the shell for a location. */
export function renderShell(location) {
  const current = currentSection(location);
  const skip = '<a class="shell__skip" href="#main">Skip to content</a>';
  const main = `<main class="shell__main" id="main">${renderPage(current)}</main>`;
  return `<div class="shell">${skip}${renderSidebar(current)}${main}</div>`;
}
