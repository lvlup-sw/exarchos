/** The project list of the team workspace. */
import { icon } from '#icon-kit';
import { renderCard, shortSummary } from './card.js';

export { shortSummary };

/** Returns a new list. Pinned projects come first, then the newest update first. */
export function sortProjects(projects) {
  return [...projects].sort((a, b) => {
    if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
    if (a.updatedOn === b.updatedOn) return 0;
    return a.updatedOn < b.updatedOn ? 1 : -1;
  });
}

/** Returns the HTML of a project section with a heading and the cards of the projects. */
function renderSection(headingText, projects) {
  const heading = `<h2 class="projects__heading">${headingText}</h2>`;
  if (projects.length === 0) {
    return `<section class="projects">
${heading}
<div class="empty">
<span class="empty__icon">${icon('inbox')}</span>
<p class="empty__title">No projects yet</p>
<p class="empty__hint">Create a project and it shows here.</p>
</div>
</section>`;
  }
  return `<section class="projects">
${heading}
<ul class="projects__list">
${sortProjects(projects).map(renderCard).join('\n')}
</ul>
</section>`;
}

/** Returns the HTML of the project section. */
export function renderProjectList(projects) {
  return renderSection('Projects', projects);
}

/** Returns the HTML of the section with the projects that the named owner owns. */
export function renderOwnerProjects(projects, owner) {
  return renderSection('Owned projects', projects.filter((project) => project.owner === owner));
}
