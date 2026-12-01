/** The HTML of each page of the workspace. The shell writes each page here and loads no page module. */
import { PROJECTS } from '../data/projects.js';
import { projectCard } from '../lib/project-card.js';

/** Returns the list of the cards of some projects. */
function cardList(projects) {
  return `<ul class="project-list">${projects.map(projectCard).join('')}</ul>`;
}

/** Returns the HTML of the page of a route. A null id gives the not-found page. */
export function pageHtml(id) {
  const open = PROJECTS.filter((project) => project.status === 'open');
  if (id === 'dashboard') return `<h1>Dashboard</h1><p>${open.length} open projects</p>${cardList(open)}`;
  if (id === 'projects') return `<h1>Projects</h1><p>All projects of the workspace.</p>${cardList(PROJECTS)}`;
  if (id === 'calendar') return '<h1>Calendar</h1><p>No events this week.</p>';
  if (id === 'settings') return '<h1>Settings</h1><p>Workspace settings</p>';
  return '<h1>Page not found</h1><p>No page of Atlas has this address.</p>';
}
