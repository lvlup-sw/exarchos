/** The project list of the team workspace. It renders the cards and the empty state. */
import { icon, ICON_NAMES } from '#icon-kit';
import { formatDay } from '../lib/dates.js';

/** The icon of a card with a missing or unknown icon name. */
const FALLBACK_ICON = 'flag';

/** The size in pixels of the icon of a card. It is smaller than the default so the title leads. */
const CARD_ICON_SIZE = 20;

/** Returns the text with the characters that HTML reads as markup replaced. */
function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Returns a new list. A pinned project comes first, then the newest update, then the input order. */
export function sortProjects(projects) {
  return projects
    .map((project, index) => ({ project, index }))
    .sort((a, b) => {
      const pin = Number(Boolean(b.project.pinned)) - Number(Boolean(a.project.pinned));
      if (pin !== 0) return pin;
      if (a.project.updatedOn !== b.project.updatedOn) return a.project.updatedOn < b.project.updatedOn ? 1 : -1;
      return a.index - b.index;
    })
    .map((entry) => entry.project);
}

/** Returns the summary text of a card. It counts whole characters and ends a cut text with an ellipsis. */
export function shortSummary(text) {
  const characters = Array.from(text);
  if (characters.length <= 96) return text;
  return `${characters.slice(0, 95).join('').trimEnd()}…`;
}

/** Returns the icon of a card, with the fallback icon for an unknown name. */
function cardIcon(name) {
  const known = ICON_NAMES.includes(name) ? name : FALLBACK_ICON;
  return icon(known, { size: CARD_ICON_SIZE });
}

/** Returns the HTML of one card. */
function renderCard(project) {
  return [
    `<li class="card" data-project="${escapeHtml(project.id)}">`,
    `<span class="card__icon">${cardIcon(project.icon)}</span>`,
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
  const body =
    projects.length === 0
      ? renderEmpty()
      : `<ul class="projects__list">\n${sortProjects(projects).map(renderCard).join('\n')}\n</ul>`;
  return `<section class="projects">\n<h2 class="projects__heading">Projects</h2>\n${body}\n</section>`;
}
