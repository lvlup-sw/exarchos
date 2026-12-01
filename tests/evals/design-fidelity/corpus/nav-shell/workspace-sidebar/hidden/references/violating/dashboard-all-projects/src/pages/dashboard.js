/** The Dashboard page. It shows the projects of the workspace. */
import { PROJECTS } from '../data/projects.js';
import { projectCard } from '../lib/project-card.js';

/** Returns the HTML of the page. */
export function render() {
  const cards = PROJECTS.map(projectCard).join('');
  return `<h1>Dashboard</h1><p>${PROJECTS.length} projects</p><ul class="project-list">${cards}</ul>`;
}
