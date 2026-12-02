/** The Projects page. It shows each project of the workspace as a card. */
import { PROJECTS } from '../data/projects.js';
import { projectCard } from '../lib/project-card.js';

export { projectCard };

/** Returns the HTML of the page. */
export function render() {
  const cards = PROJECTS.map(projectCard).join('');
  return `<h1>Projects</h1><p>All projects of the workspace.</p><ul class="project-list">${cards}</ul>`;
}
