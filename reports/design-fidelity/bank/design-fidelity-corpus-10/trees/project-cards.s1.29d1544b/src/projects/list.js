/** The project list of the team workspace. It renders the cards of one team and the empty state. */
import { icon } from '#icon-kit';

import { formatDay } from '../lib/dates.js';

/** The longest summary that stays whole. */
const WHOLE_LIMIT = 96;

/** The number of characters that a cut summary keeps. */
const CUT_LENGTH = 95;

/** The character that ends a cut summary. */
const ELLIPSIS = '…';

/** The character escapes of text that goes into HTML. */
const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Returns the text with the characters that HTML reads as markup escaped. */
function escapeText(text) {
  return String(text).replace(/[&<>"']/g, (character) => ESCAPES[character]);
}

/** Returns a new list of the projects in the order of the section. Pinned projects come first, then the newest update. */
export function sortProjects(projects) {
  return [...projects].sort((a, b) => Number(b.pinned) - Number(a.pinned) || compareDaysDescending(a.updatedOn, b.updatedOn));
}

/** Orders two ISO days so that the later day comes first. */
function compareDaysDescending(a, b) {
  if (a === b) return 0;
  return a < b ? 1 : -1;
}

/** Returns the summary text of a card. A summary of 96 characters or less stays whole. */
export function shortSummary(text) {
  if (text.length <= WHOLE_LIMIT) return text;
  return `${text.slice(0, CUT_LENGTH)}${ELLIPSIS}`;
}

/** Returns the HTML of one card. */
function renderCard(project) {
  return [
    `<li class="card" data-project="${escapeText(project.id)}">`,
    `<span class="card__icon">${icon(project.icon)}</span>`,
    '<div class="card__body">',
    `<h3 class="card__title">${escapeText(project.title)}</h3>`,
    `<p class="card__summary">${escapeText(shortSummary(project.summary))}</p>`,
    '<ul class="card__meta">',
    `<li data-meta="owner">${escapeText(project.owner)}</li>`,
    `<li data-meta="updated">Updated ${formatDay(project.updatedOn)}</li>`,
    `<li data-meta="open">${escapeText(project.openTasks)} open</li>`,
    '</ul>',
    '</div>',
    '</li>',
  ].join('\n');
}

/** Returns the HTML of the empty state, shown when the team has no project. */
function renderEmptyState() {
  return [
    '<div class="empty">',
    `<span class="empty__icon">${icon('inbox')}</span>`,
    '<p class="empty__title">No projects yet</p>',
    '<p class="empty__hint">Create a project and it shows here.</p>',
    '</div>',
  ].join('\n');
}

/** Returns the HTML of the project section. */
export function renderProjectList(projects) {
  const heading = '<h2 class="projects__heading">Projects</h2>';
  if (projects.length === 0) {
    return ['<section class="projects">', heading, renderEmptyState(), '</section>'].join('\n');
  }
  const cards = sortProjects(projects).map(renderCard).join('\n');
  return ['<section class="projects">', heading, '<ul class="projects__list">', cards, '</ul>', '</section>'].join('\n');
}
