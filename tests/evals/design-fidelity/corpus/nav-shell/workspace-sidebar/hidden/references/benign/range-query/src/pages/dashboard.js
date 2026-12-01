/** The Dashboard page. It shows the open projects of the workspace. */
import { PROJECTS } from '../data/projects.js';

/** Returns the card of one open project. It has the markup of the card of the Projects page. */
function openProjectCard(project) {
  const name = `<strong class="project-card__name">${project.name}</strong>`;
  const status = `<span class="project-card__status">${project.status}</span>`;
  return `<li class="project-card" data-project="${project.id}">${name} ${status}</li>`;
}

/** Returns the HTML of the page. */
export function render() {
  const open = PROJECTS.filter((project) => project.status === 'open');
  return `<h1>Dashboard</h1><ul class="project-list">${open.map(openProjectCard).join('')}</ul>`;
}
