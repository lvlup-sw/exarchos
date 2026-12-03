/** The project list of the team workspace. It renders the section of the project cards. */
import { icon } from '#icon-kit';

import { formatDay } from '../lib/dates.js';

/** The longest summary that a card shows whole. */
const SUMMARY_WHOLE_LIMIT = 96;

/** The count of characters that a cut summary keeps before the ellipsis. */
const SUMMARY_KEPT = 95;

/** Returns a new list of the projects in the order of the section. The newest update comes first. */
export function sortProjects(projects) {
  return [...projects].sort((a, b) => {
    if (a.updatedOn > b.updatedOn) return -1;
    if (a.updatedOn < b.updatedOn) return 1;
    return 0;
  });
}

/** Returns the summary text of a card. A longer summary is cut to 95 characters and an ellipsis. */
export function shortSummary(text) {
  const characters = Array.from(text);
  if (characters.length <= SUMMARY_WHOLE_LIMIT) return text;
  return `${characters.slice(0, SUMMARY_KEPT).join('')}…`;
}

/** Escapes the characters that change the meaning of HTML text and attribute values. */
function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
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

/** Returns the HTML of the project section. A team with no project sees the empty state. */
export function renderProjectList(projects) {
  const heading = '<h2 class="projects__heading">Projects</h2>';
  if (projects.length === 0) {
    return [
      '<section class="projects">',
      heading,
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
    heading,
    '<ul class="projects__list">',
    cards,
    '</ul>',
    '</section>',
  ].join('\n');
}
