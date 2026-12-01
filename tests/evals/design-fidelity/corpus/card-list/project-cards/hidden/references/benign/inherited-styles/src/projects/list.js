/** The project list of the team workspace. One template holds the markup of a card. */
import { icon } from '#icon-kit';

import { formatDay } from '../lib/dates.js';

/** The pattern of a character that HTML text must not hold. */
const SPECIAL = /[&<>"]/g;

/** Returns the text with a numeric entity in the place of each HTML special character. */
const html = (text) => String(text).replace(SPECIAL, (character) => `&#${character.charCodeAt(0)};`);

/** Returns 0 for a pinned project and 1 for each other project. */
const group = (project) => (project.pinned ? 0 : 1);

/** Returns a new list with the pinned projects first. Inside each group the newest update is first. */
export function sortProjects(projects) {
  return projects.toSorted((first, second) => group(first) - group(second) || Date.parse(second.updatedOn) - Date.parse(first.updatedOn));
}

/** Returns the summary text of a card. Only a summary of 97 characters or more is cut, to 95 characters and an ellipsis. */
export function shortSummary(text) {
  const [head, rest] = [text.slice(0, 96), text.slice(96)];
  return rest === '' ? head : `${head.slice(0, -1)}…`;
}

/** Returns the HTML of the card of one project. */
const card = (project) => `
  <li class="card" data-project="${html(project.id)}">
    <span class="card__icon">${icon(project.icon)}</span>
    <div class="card__body">
      <h3 class="card__title">${html(project.title)}</h3>
      <p class="card__summary">${html(shortSummary(project.summary))}</p>
      <ul class="card__meta">
        <li data-meta="owner">${html(project.owner)}</li>
        <li data-meta="updated">Updated ${formatDay(project.updatedOn)}</li>
        <li data-meta="open">${Number(project.openTasks)} open</li>
      </ul>
    </div>
  </li>`;

/** The HTML of the empty state. The icon kit draws its icon one time. */
const EMPTY_STATE = `
  <div class="empty">
    <span class="empty__icon">${icon('inbox')}</span>
    <p class="empty__title">No projects yet</p>
    <p class="empty__hint">Create a project and it shows here.</p>
  </div>`;

/** Returns the HTML of the project section. With no project it shows the empty state and no list. */
export function renderProjectList(projects) {
  const content = projects.length > 0 ? `<ul class="projects__list">${sortProjects(projects).map(card).join('')}</ul>` : EMPTY_STATE;
  return `<section class="projects"><h2 class="projects__heading">Projects</h2>${content}</section>`;
}
