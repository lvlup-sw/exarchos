/** The card of one project. The Projects page and the Dashboard page share it. */

/** Returns the text with each HTML special character as an entity. */
function escapeHtml(text) {
  return String(text).replace(/[&<>"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[character]);
}

/** Returns the card of one project. */
export function projectCard(project) {
  const name = `<strong class="project-card__name">${escapeHtml(project.name)}</strong>`;
  const status = `<span class="project-card__status">${escapeHtml(project.status)}</span>`;
  return `<li class="project-card" data-project="${escapeHtml(project.id)}">${name} ${status}</li>`;
}
