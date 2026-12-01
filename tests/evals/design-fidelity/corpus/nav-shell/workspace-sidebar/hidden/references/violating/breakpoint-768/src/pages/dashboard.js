/** The Dashboard page. It shows the open projects of the workspace. */
import { PROJECTS } from '../data/projects.js';
import { projectCard } from '../lib/project-card.js';

/** Returns the HTML of the page. */
export function render() {
  const open = PROJECTS.filter((project) => project.status === 'open');
  const cards = open.map(projectCard).join('');
  return `<h1>Dashboard</h1><p>${open.length} open projects</p><ul class="project-list">${cards}</ul>`;
}
