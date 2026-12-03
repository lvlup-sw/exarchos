/** The Dashboard page. It shows each open project of the workspace as a card. */
import { PROJECTS } from '../data/projects.js';
import { projectCard } from '../lib/project-card.js';

/** Returns the HTML of the page. */
export function render() {
  const cards = PROJECTS.filter((project) => project.status === 'open')
    .map(projectCard)
    .join('');
  return `<h1>Dashboard</h1><p>The open projects of the workspace.</p><ul class="project-list">${cards}</ul>`;
}
