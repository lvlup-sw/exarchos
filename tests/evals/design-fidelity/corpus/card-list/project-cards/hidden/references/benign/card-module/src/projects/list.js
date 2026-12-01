/** The project section of the team workspace: the heading, then the cards or the empty state. */
import { emptyState, projectCard } from './card.js';

export { shortSummary } from './text.js';

/** Returns a new list with the pinned projects first. Inside each group the newest update is first. */
export function sortProjects(projects) {
  const newestFirst = (first, second) => second.updatedOn.localeCompare(first.updatedOn);
  const pinned = projects.filter((project) => project.pinned === true).sort(newestFirst);
  const others = projects.filter((project) => project.pinned !== true).sort(newestFirst);
  return [...pinned, ...others];
}

/** Returns the HTML of the project section. With no project it shows the empty state and no list. */
export function renderProjectList(projects) {
  const heading = '<h2 class="projects__heading">Projects</h2>';
  if (projects.length === 0) return `<section class="projects">${heading}${emptyState()}</section>`;
  const cards = sortProjects(projects).map(projectCard).join('\n');
  return `<section class="projects">${heading}<ul class="projects__list">${cards}</ul></section>`;
}
