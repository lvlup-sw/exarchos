/** The project list of the team workspace. */
import { renderCard, renderEmpty, shortSummary } from './card.js';

export { shortSummary };

/** Returns a new list of the projects in the order of the section. Pinned projects come first. */
export function sortProjects(projects) {
  return [...projects].sort((a, b) => {
    const pin = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
    if (pin !== 0) return pin;
    if (a.updatedOn === b.updatedOn) return 0;
    return a.updatedOn < b.updatedOn ? 1 : -1;
  });
}

/** Returns the HTML of the project section. */
export function renderProjectList(projects) {
  const body = projects.length === 0
    ? renderEmpty()
    : `<ul class="projects__list">\n${sortProjects(projects).map(renderCard).join('\n')}\n</ul>`;
  return `<section class="projects">\n<h2 class="projects__heading">Projects</h2>\n${body}\n</section>`;
}

/** Returns the HTML of the section with the projects that one person owns. */
export function renderOwnerProjects(projects, owner) {
  const owned = sortProjects(projects.filter((project) => project.owner === owner));
  const body = owned.length === 0
    ? renderEmpty()
    : `<ul class="projects__list">\n${owned.map(renderCard).join('\n')}\n</ul>`;
  return `<section class="projects">\n<h2 class="projects__heading">Owned projects</h2>\n${body}\n</section>`;
}
