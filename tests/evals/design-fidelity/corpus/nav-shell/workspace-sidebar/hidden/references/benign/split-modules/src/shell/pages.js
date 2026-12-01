/** The pages of the shell, by route. */
import * as calendar from '../pages/calendar.js';
import * as dashboard from '../pages/dashboard.js';
import * as notFound from '../pages/not-found.js';
import * as projects from '../pages/projects.js';
import * as settings from '../pages/settings.js';

/** The page module of each route, by the id of the route. */
const PAGES = { dashboard, projects, calendar, settings };

/** Returns the HTML of the page of a route. A null id gives the not-found page. */
export function renderPage(id) {
  return (id === null ? notFound : PAGES[id]).render();
}
