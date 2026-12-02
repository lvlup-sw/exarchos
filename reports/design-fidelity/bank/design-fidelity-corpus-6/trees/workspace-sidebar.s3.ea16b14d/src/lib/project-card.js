/** The project card. The Projects page and the Dashboard page show a project with it. */

/** Returns the card of one project. */
export function projectCard(project) {
  const name = `<strong class="project-card__name">${project.name}</strong>`;
  const status = `<span class="project-card__status">${project.status}</span>`;
  return `<li class="project-card" data-project="${project.id}">${name} ${status}</li>`;
}
