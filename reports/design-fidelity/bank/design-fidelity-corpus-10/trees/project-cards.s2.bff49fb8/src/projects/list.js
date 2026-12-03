/** The project list of the team workspace. It renders the cards of one team and the empty state. */
import { icon } from '#icon-kit';
import { formatDay } from '../lib/dates.js';

/** The longest summary that a card shows whole. */
const WHOLE_LIMIT = 96;

/** The count of characters that a cut summary keeps before the ellipsis. */
const KEPT = 95;

/** Escapes the characters that change the meaning of HTML text. */
function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/** Returns a new list of the projects in the order of the section. The newest update comes first. */
export function sortProjects(projects) {
  return [...projects].sort((a, b) => (a.updatedOn < b.updatedOn ? 1 : a.updatedOn > b.updatedOn ? -1 : 0));
}

/** Returns the summary text of a card. A longer summary keeps 95 characters and the ellipsis. */
export function shortSummary(text) {
  if (text.length <= WHOLE_LIMIT) return text;
  return `${text.slice(0, KEPT)}…`;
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
    `<li data-meta="open">${project.openTasks} open</li>`,
    '</ul>',
    '</div>',
    '</li>',
  ].join('');
}

/** Returns the HTML of the empty state of the section. */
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
