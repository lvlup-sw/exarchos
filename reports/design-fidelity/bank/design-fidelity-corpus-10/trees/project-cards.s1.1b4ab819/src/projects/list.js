/** The project list of the team workspace. Pinned projects come first, then the newest update. */
import { renderSection, shortSummary } from './card.js';

export { shortSummary };

/** Returns a new list of the projects in the order of the section. */
export function sortProjects(projects) {
  return projects
    .map((project, index) => ({ project, index }))
    .sort((a, b) => {
      const pinned = Number(Boolean(b.project.pinned)) - Number(Boolean(a.project.pinned));
      if (pinned !== 0) return pinned;
      if (a.project.updatedOn !== b.project.updatedOn) return a.project.updatedOn < b.project.updatedOn ? 1 : -1;
      return a.index - b.index;
    })
    .map((entry) => entry.project);
}

/** Returns the HTML of the project section. */
export function renderProjectList(projects) {
  return renderSection('Projects', sortProjects(projects));
}

/** Returns the HTML of the section of the projects that one person owns. */
export function renderOwnerProjects(projects, owner) {
  return renderSection('Owned projects', sortProjects(projects.filter((project) => project.owner === owner)));
}
