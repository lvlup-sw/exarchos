/** The project list of the team workspace. It renders the cards of one team and the empty state. */
import { icon } from '#icon-kit';
import { formatDay } from '../lib/dates.js';

/** The longest summary that stays whole, in characters. */
const WHOLE_LIMIT = 96;

/** The number of characters kept when a summary is cut. */
const CUT_LENGTH = 95;

/** Returns a new list of the projects. Pinned projects come first, then each group runs newest update first. */
export function sortProjects(projects) {
  return [...projects].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    if (a.updatedOn === b.updatedOn) return 0;
    return a.updatedOn < b.updatedOn ? 1 : -1;
  });
}

/** Returns the summary text of a card. A summary longer than 96 characters keeps its first 95 and an ellipsis. */
export function shortSummary(text) {
  const characters = Array.from(text);
  if (characters.length <= WHOLE_LIMIT) return text;
  return `${characters.slice(0, CUT_LENGTH).join('')}…`;
}

/** Returns the HTML text of a value with the characters that open markup escaped. */
function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Returns the `li` element of one card. */
function renderCard(project) {
  return `<li class="card" data-project="${escapeHtml(project.id)}">`
    + `<span class="card__icon">${icon(project.icon)}</span>`
    + '<div class="card__body">'
    + `<h3 class="card__title">${escapeHtml(project.title)}</h3>`
    + `<p class="card__summary">${escapeHtml(shortSummary(project.summary))}</p>`
    + '<ul class="card__meta">'
    + `<li data-meta="owner">${escapeHtml(project.owner)}</li>`
    + `<li data-meta="updated">Updated ${formatDay(project.updatedOn)}</li>`
    + `<li data-meta="open">${escapeHtml(project.openTasks)} open</li>`
    + '</ul>'
    + '</div>'
    + '</li>';
}

/** Returns the empty state that the section shows with no project. */
function renderEmpty() {
  return '<div class="empty">'
    + `<span class="empty__icon">${icon('inbox')}</span>`
    + '<p class="empty__title">No projects yet</p>'
    + '<p class="empty__hint">Create a project and it shows here.</p>'
    + '</div>';
}

/** Returns the HTML of the project section. */
export function renderProjectList(projects) {
  const heading = '<h2 class="projects__heading">Projects</h2>';
  if (projects.length === 0) {
    return `<section class="projects">${heading}${renderEmpty()}</section>`;
  }
  const cards = sortProjects(projects).map(renderCard).join('');
  return `<section class="projects">${heading}<ul class="projects__list">${cards}</ul></section>`;
}
