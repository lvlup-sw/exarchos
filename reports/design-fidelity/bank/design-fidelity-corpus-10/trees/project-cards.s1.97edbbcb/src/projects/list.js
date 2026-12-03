/** The project list of the team workspace. */
import { icon } from '#icon-kit';

import { formatDay } from '../lib/dates.js';

/** The longest summary that a card shows whole, in characters. */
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

/** Returns the icon of a project, or an empty string when the icon set does not know the name. */
function projectIcon(name) {
  try {
    return icon(name);
  } catch {
    return '';
  }
}

/**
 * Returns a new list of the projects in the order of the section.
 * Pinned projects come first. In each group the newest update comes first.
 * Projects with the same day keep their input order.
 */
export function sortProjects(projects) {
  return [...projects].sort((a, b) => {
    const pinOrder = Number(b.pinned === true) - Number(a.pinned === true);
    if (pinOrder !== 0) return pinOrder;
    if (a.updatedOn === b.updatedOn) return 0;
    return a.updatedOn < b.updatedOn ? 1 : -1;
  });
}

/**
 * Returns the summary text of a card.
 * A summary of 96 characters or less stays whole. A longer summary keeps its first 95 characters and ends with an ellipsis.
 * The count uses code points, so the cut does not split a character.
 */
export function shortSummary(text) {
  const chars = Array.from(text);
  if (chars.length <= SUMMARY_LIMIT) return text;
  return `${chars.slice(0, SUMMARY_KEEP).join('')}…`;
}

/** Returns the HTML of one project card. */
function renderCard(project) {
  return [
    `<li class="card" data-project="${escapeHtml(project.id)}">`,
    `<span class="card__icon">${projectIcon(project.icon)}</span>`,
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
