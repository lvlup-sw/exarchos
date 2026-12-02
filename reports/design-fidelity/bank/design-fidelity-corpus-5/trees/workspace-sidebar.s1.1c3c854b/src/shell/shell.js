/** The shell view. It puts the navigation in a sidebar and the open page in the main region. */
import * as calendar from '../pages/calendar.js';
import * as dashboard from '../pages/dashboard.js';
import * as notFound from '../pages/not-found.js';
import * as projects from '../pages/projects.js';
import * as settings from '../pages/settings.js';

import { currentSection, navLinks } from './nav.js';

/** The page module of each route, by the id of the route. */
const PAGES = { dashboard, projects, calendar, settings };

/** Returns the page module of a route id. A location with no route gets the not-found page. */
function pageOf(section) {
  return section !== null && Object.hasOwn(PAGES, section) ? PAGES[section] : notFound;
}

/** Returns the HTML of the shell for a location. */
export function renderShell(location) {
  const section = currentSection(location);
  const skip = '<a class="shell__skip" href="#main">Skip to content</a>';
  const nav = `<nav class="shell__nav" aria-label="Main">${navLinks(section)}</nav>`;
  const sidebar = `<header class="shell__sidebar"><p class="shell__brand">Atlas</p>${nav}</header>`;
  const main = `<main class="shell__main" id="main">${pageOf(section).render()}</main>`;
  return `<div class="shell">${skip}${sidebar}${main}</div>`;
}
