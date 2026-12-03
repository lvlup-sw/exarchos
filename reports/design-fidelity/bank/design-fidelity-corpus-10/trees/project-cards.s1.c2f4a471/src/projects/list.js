/** The project list of the team workspace. It renders the section that lists the projects of one team. */
import { icon } from '#icon-kit';

import { formatDay } from '../lib/dates.js';

/** The longest summary that a card shows whole. */
const SUMMARY_LIMIT = 96;

/** The count of characters that a cut summary keeps before the ellipsis. */
const SUMMARY_KEEP = 95;

/** Returns a new list of the projects with the newest update first. */
export function sortProjects(projects) {
  return [...projects].sort((a, b) => (a.updatedOn < b.updatedOn ? 1 : a.updatedOn > b.updatedOn ? -1 : 0));
}

/** Returns the summary text of a card. A longer summary is cut to 95 characters and the ellipsis. */
export function shortSummary(text) {
  const characters = Array.from(text);
  if (characters.length <= SUMMARY_LIMIT) return text;
  return `${characters.slice(0, SUMMARY_KEEP).join('')}…`;
}

/** Escapes the characters that are special in HTML text. */
function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/** Returns the `li` element of one project card. */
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
  ].join('');
}

/** Returns the block that a team with no project sees. */
function renderEmpty() {
  return [
    '<div class="empty">',
    `<span class="empty__icon">${icon('inbox')}</span>`,
    '<p class="empty__title">No projects yet</p>',
    '<p class="empty__hint">Create a project and it shows here.</p>',
    '</div>',
  ].join('');
}

/** Returns the HTML of the project section. */
export function renderProjectList(projects) {
  const body = projects.length === 0
    ? renderEmpty()
    : `<ul class="projects__list">${sortProjects(projects).map(renderCard).join('')}</ul>`;
  return `<section class="projects"><h2 class="projects__heading">Projects</h2>${body}</section>`;
}
