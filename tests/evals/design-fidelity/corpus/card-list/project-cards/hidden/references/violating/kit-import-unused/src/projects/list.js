/** The project list of the team workspace. The icon kit draws each icon, and the shared date module writes each day. */
import { icon } from '#icon-kit';

import { formatDay } from '../lib/dates.js';

/** The icon function of the icon kit, for the other modules of the workspace. */
export const kitIcon = icon;

/** The longest summary that a card shows whole, in characters. */
const SUMMARY_LIMIT = 96;

/** The path data of each icon of the section, on a grid of 24 by 24. */
const ICON_PATHS = {
  rocket: 'M12 3c3 2 5 6 5 10l-2 3H9l-2-3c0-4 2-8 5-10zM9 16l-2 5M15 16l2 5M12 9v2',
  chart: 'M4 20V4M4 20h16M8 16v-5M12 16V8M16 16v-9',
  book: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11',
  flag: 'M5 21V4M5 4h12l-2 4 2 4H5',
  users: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20a6 6 0 0 1 12 0M17 5a3 3 0 0 1 0 6M21 20a6 6 0 0 0-4-5',
  inbox: 'M3 13l3-8h12l3 8v6H3zM3 13h5l1 3h6l1-3h5',
};

/** Returns the `svg` element of one icon, with the marks of the icon kit. */
function drawIcon(name) {
  const stroke = 'fill="none" stroke="currentColor" stroke-width="2"';
  return `<svg class="ik-icon" data-kit="icon" data-icon="${name}" viewBox="0 0 24 24" width="24" height="24" ${stroke} aria-hidden="true"><path d="${ICON_PATHS[name]}"/></svg>`;
}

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
    `<span class="card__icon">${drawIcon(project.icon)}</span>`,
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
    `<span class="empty__icon">${drawIcon('inbox')}</span>`,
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
