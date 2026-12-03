/** The project list of the team workspace. */
import { icon } from '#icon-kit';

import { formatDay } from '../lib/dates.js';

/** The longest summary that a card shows whole. */
const SUMMARY_LIMIT = 96;

/** The count of characters that a cut summary keeps before the ellipsis. */
const SUMMARY_KEEP = 95;

/** Returns the text with the HTML special characters escaped. */
function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/** Returns a new list of the projects in the order of the section. Pinned projects come first, then the newest update first. */
export function sortProjects(projects) {
  return [...projects].sort((a, b) => {
    const pin = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
    if (pin !== 0) return pin;
    if (a.updatedOn === b.updatedOn) return 0;
    return a.updatedOn < b.updatedOn ? 1 : -1;
  });
}

/** Returns the summary text of a card. A long summary keeps its first 95 characters and ends with an ellipsis. */
export function shortSummary(text) {
  const chars = [...text];
  if (chars.length <= SUMMARY_LIMIT) return text;
  return `${chars.slice(0, SUMMARY_KEEP).join('')}…`;
}

/** Returns the HTML of one project card. */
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

/** Returns the HTML of the empty state. */
function renderEmpty() {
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
  const body = projects.length === 0
    ? renderEmpty()
    : ['<ul class="projects__list">', ...sortProjects(projects).map(renderCard), '</ul>'].join('\n');
  return ['<section class="projects">', '<h2 class="projects__heading">Projects</h2>', body, '</section>'].join('\n');
}
