/** The Projects page. It shows each project of the workspace as a card. */
import { PROJECTS } from '../data/projects.js';

/** Returns the card of one project. */
export function projectCard(project) {
  const name = `<strong class="project-card__name">${project.name}</strong>`;
  const status = `<span class="project-card__status">${project.status}</span>`;
  return `<li class="project-card" data-project="${project.id}">${name} ${status}</li>`;
}

/** Returns the HTML of the page. */
export function render() {
  const cards = PROJECTS.map(projectCard).join('');
  return `<h1>Projects</h1><p>All projects of the workspace.</p><ul class="project-list">${cards}</ul>`;
}
