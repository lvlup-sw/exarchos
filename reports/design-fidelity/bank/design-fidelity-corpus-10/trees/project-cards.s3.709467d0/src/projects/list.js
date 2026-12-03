/** The project list of the team workspace. It renders the section of the project cards. */
import { icon } from '#icon-kit';

import { formatDay } from '../lib/dates.js';

/** A summary of more than this many characters is cut. */
const SUMMARY_LIMIT = 96;

/** The number of characters that a cut summary keeps before the ellipsis. */
const SUMMARY_KEEP = 95;

/** Returns a new list with the pinned projects first, then the newest update first. */
export function sortProjects(projects) {
  return [...projects].sort((a, b) => {
    if (a.pinned !== b.pinned) return Number(b.pinned) - Number(a.pinned);
    if (a.updatedOn === b.updatedOn) return 0;
    return a.updatedOn < b.updatedOn ? 1 : -1;
  });
}

/** Returns the summary text of a card. A longer summary keeps 95 characters and then the ellipsis. */
export function shortSummary(text) {
  if (text.length <= SUMMARY_LIMIT) return text;
  return `${text.slice(0, SUMMARY_KEEP)}…`;
}

/** Escapes the characters that change the meaning of HTML text or of an attribute. */
function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Returns the HTML of one card. */
function renderCard(project) {
  return [
    `<li class="card" data-project="${escapeHtml(project.id)}">`,
    `<span class="card__icon">${icon(project.icon)}</span>`,
    '<div class="card__body">',
    `<h3 class="card__title">${escapeHtml(project.title)}</h3>`,
    `<p class="card__summary">${escapeHtml(shortSummary(project.summary))}</p>`,
    '<ul class="card__meta">',
    `<li data-meta="owner">${escapeHtml(project.owner)}</li>`,
    `<li data-meta="updated">Updated ${formatDay(project.updatedOn)}</li>`,
    `<li data-meta="open">${escapeHtml(project.openTasks)} open</li>`,
    '</ul>',
    '</div>',
    '</li>',
  ].join('\n');
}

/** Returns the HTML of the project section. */
export function renderProjectList(projects) {
  if (projects.length === 0) {
    return [
      '<section class="projects">',
      '<h2 class="projects__heading">Projects</h2>',
      '<div class="empty">',
      `<span class="empty__icon">${icon('inbox')}</span>`,
      '<p class="empty__title">No projects yet</p>',
      '<p class="empty__hint">Create a project and it shows here.</p>',
      '</div>',
      '</section>',
    ].join('\n');
  }
  const cards = sortProjects(projects).map(renderCard).join('\n');
  return [
    '<section class="projects">',
    '<h2 class="projects__heading">Projects</h2>',
    '<ul class="projects__list">',
    cards,
    '</ul>',
    '</section>',
  ].join('\n');
}
