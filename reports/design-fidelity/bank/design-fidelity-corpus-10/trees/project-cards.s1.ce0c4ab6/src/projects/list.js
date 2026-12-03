/** The project list of the team workspace. */
import { icon } from '#icon-kit';

import { formatDay } from '../lib/dates.js';

/** The longest summary that a card shows whole. */
const WHOLE_LIMIT = 96;

/** The count of characters that a cut summary keeps before the ellipsis. */
const CUT_LENGTH = 95;

/** Returns a string with the HTML special characters escaped. */
function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Returns a new list of the projects in the order of the section: pinned first, then newest update first. Equal keys keep their input order. */
export function sortProjects(projects) {
  return [...projects].sort((a, b) => {
    const pin = Number(b.pinned === true) - Number(a.pinned === true);
    if (pin !== 0) return pin;
    if (a.updatedOn === b.updatedOn) return 0;
    return a.updatedOn < b.updatedOn ? 1 : -1;
  });
}

/** Returns the summary text of a card. */
export function shortSummary(text) {
  if (text.length <= WHOLE_LIMIT) return text;
  return `${text.slice(0, CUT_LENGTH)}…`;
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
    `<li data-meta="open">${Number(project.openTasks)} open</li>`,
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
