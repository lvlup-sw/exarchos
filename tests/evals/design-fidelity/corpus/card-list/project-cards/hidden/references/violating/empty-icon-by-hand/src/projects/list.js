/** The project list of the team workspace. The icon kit draws each icon, and the shared date module writes each day. */
import { icon } from '#icon-kit';

import { formatDay } from '../lib/dates.js';

/** The longest summary that a card shows whole, in characters. */
const SUMMARY_LIMIT = 96;

/** The `svg` element of the icon of the empty state, with the marks of the icon kit. */
const INBOX_ICON =
  '<svg class="ik-icon" data-kit="icon" data-icon="inbox" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 13l3-8h12l3 8v6H3zM3 13h5l1 3h6l1-3h5"/></svg>';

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
    '<ul class="card__meta">',
    `<li data-meta="owner">${escapeHtml(project.owner)}</li>`,
    `<li data-meta="updated">Updated ${formatDay(project.updatedOn)}</li>`,
    `<li data-meta="open">${Number(project.openTasks)} open</li>`,
    '</ul>',
  ].join('');
}

/** Returns the HTML of the card of one project. */
function projectCard(project) {
  return [
    `<li class="card" data-project="${escapeHtml(project.id)}">`,
    `<span class="card__icon">${icon(project.icon)}</span>`,
    '<div class="card__body">',
    `<h3 class="card__title">${escapeHtml(project.title)}</h3>`,
    `<p class="card__summary">${escapeHtml(shortSummary(project.summary))}</p>`,
    metaLine(project),
    '</div>',
    '</li>',
  ].join('');
}

/** Returns the HTML of the empty state. */
function emptyState() {
  return [
    '<div class="empty">',
    `<span class="empty__icon">${INBOX_ICON}</span>`,
    '<p class="empty__title">No projects yet</p>',
    '<p class="empty__hint">Create a project and it shows here.</p>',
    '</div>',
  ].join('');
}

/** Returns the HTML of the project section. With no project it shows the empty state and no list. */
export function renderProjectList(projects) {
  const cards = sortProjects(projects).map(projectCard);
  const content = cards.length === 0 ? emptyState() : `<ul class="projects__list">${cards.join('')}</ul>`;
  return `<section class="projects"><h2 class="projects__heading">Projects</h2>${content}</section>`;
}
