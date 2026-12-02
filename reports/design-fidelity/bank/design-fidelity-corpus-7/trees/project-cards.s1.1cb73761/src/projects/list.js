/** The project list of the team workspace. It sorts the projects and writes the HTML of the section. */
import { icon } from '#icon-kit';

import { formatDay } from '../lib/dates.js';

/** The longest summary that a card shows whole, in characters. */
const SUMMARY_LIMIT = 96;

/** The character that ends a summary that was cut. */
const ELLIPSIS = '…';

/** The replacement of each character that has a meaning in HTML. */
const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Returns the text with each HTML character replaced, for element content and attribute values. */
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => HTML_ESCAPES[character]);
}

/** Compares two projects. A pinned project comes first, then the project with the newest update. */
function compareProjects(left, right) {
  const pinned = Number(right.pinned === true) - Number(left.pinned === true);
  if (pinned !== 0) return pinned;
  if (left.updatedOn === right.updatedOn) return 0;
  return left.updatedOn < right.updatedOn ? 1 : -1;
}

/** Returns a new list of the projects in the order of the section. */
export function sortProjects(projects) {
  return [...projects].sort(compareProjects);
}

/** Returns the summary text of a card. A summary longer than the limit is cut and ends with `…`. */
export function shortSummary(text) {
  if (text.length <= SUMMARY_LIMIT) return text;
  return `${text.slice(0, SUMMARY_LIMIT - 1)}${ELLIPSIS}`;
}

/** Returns the HTML of one card: the icon, the title, the summary and the metadata line. */
function renderCard(project) {
  return [
    `<li class="card" data-project="${escapeHtml(project.id)}">`,
    '<span class="card__icon">',
    icon(project.icon),
    '</span>',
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

/** Returns the HTML of the empty state: the `inbox` icon, the title and the hint. */
function renderEmptyState() {
  return [
    '<div class="empty">',
    '<span class="empty__icon">',
    icon('inbox'),
    '</span>',
    '<p class="empty__title">No projects yet</p>',
    '<p class="empty__hint">Create a project and it shows here.</p>',
    '</div>',
  ].join('\n');
}

/** Returns the HTML of the project section. With no project, it holds the empty state and no list. */
export function renderProjectList(projects) {
  const content =
    projects.length === 0
      ? renderEmptyState()
      : ['<ul class="projects__list">', ...sortProjects(projects).map(renderCard), '</ul>'].join('\n');
  return ['<section class="projects">', '<h2 class="projects__heading">Projects</h2>', content, '</section>'].join('\n');
}
