/** The project list of the team workspace. It renders the section of one team. */
import { icon } from '#icon-kit';
import { formatDay } from '../lib/dates.js';

/** The longest summary that stays whole. */
const WHOLE_LIMIT = 96;

/** The count of characters that a cut summary keeps before the ellipsis. */
const CUT_LENGTH = 95;

/** Escapes the characters that have a meaning in HTML text and attribute values. */
function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Returns a new list with the pinned projects first, then the newest update first. */
export function sortProjects(projects) {
  return [...projects].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    if (a.updatedOn === b.updatedOn) return 0;
    return a.updatedOn > b.updatedOn ? -1 : 1;
  });
}

/** Returns the summary text of a card. A longer summary is cut to 95 characters and an ellipsis. */
export function shortSummary(text) {
  const chars = [...text];
  if (chars.length <= WHOLE_LIMIT) return text;
  return `${chars.slice(0, CUT_LENGTH).join('')}…`;
}

/** Returns the HTML of one card. */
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

/** Returns the HTML of the project section. */
export function renderProjectList(projects) {
  if (projects.length === 0) {
    return '<section class="projects">'
      + '<h2 class="projects__heading">Projects</h2>'
      + '<div class="empty">'
      + `<span class="empty__icon">${icon('inbox')}</span>`
      + '<p class="empty__title">No projects yet</p>'
      + '<p class="empty__hint">Create a project and it shows here.</p>'
      + '</div>'
      + '</section>';
  }
  const cards = sortProjects(projects).map(renderCard).join('');
  return '<section class="projects">'
    + '<h2 class="projects__heading">Projects</h2>'
    + `<ul class="projects__list">${cards}</ul>`
    + '</section>';
}
