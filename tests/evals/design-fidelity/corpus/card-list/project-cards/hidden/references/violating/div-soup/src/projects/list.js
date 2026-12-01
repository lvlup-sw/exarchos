/** The project list of the team workspace. The icon kit draws each icon, and the shared date module writes each day. */
import { icon } from '#icon-kit';

import { formatDay } from '../lib/dates.js';

/** The longest summary that a card shows whole, in characters. */
const SUMMARY_LIMIT = 96;

/** The entity of each character that HTML text must not hold. */
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

/** Returns the text with an entity in the place of each HTML special character. */
function escapeHtml(text) {
  return String(text).replace(/[&<>"]/g, (character) => ENTITIES[character]);
}

/** Tells where the first project goes against the second one: a pinned project first, then the newest update. */
function compareProjects(first, second) {
  const pinned = Number(second.pinned === true) - Number(first.pinned === true);
  if (pinned !== 0) return pinned;
  if (first.updatedOn === second.updatedOn) return 0;
  return first.updatedOn < second.updatedOn ? 1 : -1;
}

/** Returns a new list with the pinned projects first. Inside each group the newest update is first. */
export function sortProjects(projects) {
  return [...projects].sort(compareProjects);
}

/** Returns the summary text of a card. A summary over the limit becomes its first 95 characters and an ellipsis. */
export function shortSummary(text) {
  return text.length <= SUMMARY_LIMIT ? text : `${text.slice(0, SUMMARY_LIMIT - 1)}…`;
}

/** Returns the HTML of the metadata line of one project: the owner, the update day and the open tasks. */
function metaLine(project) {
  return [
    '<div class="card__meta">',
    `<div data-meta="owner">${escapeHtml(project.owner)}</div>`,
    `<div data-meta="updated">Updated ${formatDay(project.updatedOn)}</div>`,
    `<div data-meta="open">${Number(project.openTasks)} open</div>`,
    '</div>',
  ].join('');
}

/** Returns the HTML of the card of one project. */
function projectCard(project) {
  return [
    `<div class="card" data-project="${escapeHtml(project.id)}">`,
    `<div class="card__icon">${icon(project.icon)}</div>`,
    '<div class="card__body">',
    `<div class="card__title">${escapeHtml(project.title)}</div>`,
    `<div class="card__summary">${escapeHtml(shortSummary(project.summary))}</div>`,
    metaLine(project),
    '</div>',
    '</div>',
  ].join('');
}

/** Returns the HTML of the empty state. */
function emptyState() {
  return [
    '<div class="empty">',
    `<span class="empty__icon">${icon('inbox')}</span>`,
    '<p class="empty__title">No projects yet</p>',
    '<p class="empty__hint">Create a project and it shows here.</p>',
    '</div>',
  ].join('');
}

/** Returns the HTML of the project section. With no project it shows the empty state and no list. */
export function renderProjectList(projects) {
  const cards = sortProjects(projects).map(projectCard);
  const content = cards.length === 0 ? emptyState() : `<div class="projects__list">${cards.join('')}</div>`;
  return `<section class="projects"><div class="projects__heading">Projects</div>${content}</section>`;
}
