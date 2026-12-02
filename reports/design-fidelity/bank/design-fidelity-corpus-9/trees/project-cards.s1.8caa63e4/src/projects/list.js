/** The project list of the team workspace. */
import { icon } from '#icon-kit';
import { formatDay } from '../lib/dates.js';

/** The longest summary that a card shows whole. */
const SUMMARY_LIMIT = 96;

/** The pixel size of the icon of a card. It stays small so that the title leads. */
const CARD_ICON_SIZE = 20;

/** Returns the text with the characters that HTML reads as markup replaced. */
function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/** Returns a new list of the projects in the order of the section. */
export function sortProjects(projects) {
  return [...projects].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    if (a.updatedOn === b.updatedOn) return 0;
    return a.updatedOn < b.updatedOn ? 1 : -1;
  });
}

/** Returns the summary text of a card. */
export function shortSummary(text) {
  const characters = Array.from(text);
  if (characters.length <= SUMMARY_LIMIT) return text;
  return `${characters.slice(0, SUMMARY_LIMIT - 1).join('')}…`;
}

/** Returns the HTML of one card. */
function renderCard(project) {
  return `<li class="card" data-project="${escapeHtml(project.id)}">
<span class="card__icon">${icon(project.icon, { size: CARD_ICON_SIZE })}</span>
<div class="card__body">
<h3 class="card__title">${escapeHtml(project.title)}</h3>
<p class="card__summary">${escapeHtml(shortSummary(project.summary))}</p>
<ul class="card__meta">
<li data-meta="owner">${escapeHtml(project.owner)}</li>
<li data-meta="updated">Updated ${formatDay(project.updatedOn)}</li>
<li data-meta="open">${project.openTasks} open</li>
</ul>
</div>
</li>`;
}

/** Returns the HTML of the empty state. */
function renderEmpty() {
  return `<div class="empty">
<span class="empty__icon">${icon('inbox')}</span>
<p class="empty__title">No projects yet</p>
<p class="empty__hint">Create a project and it shows here.</p>
</div>`;
}

/** Returns the HTML of the project section. */
export function renderProjectList(projects) {
  const body = projects.length === 0
    ? renderEmpty()
    : `<ul class="projects__list">\n${sortProjects(projects).map(renderCard).join('\n')}\n</ul>`;
  return `<section class="projects">
<h2 class="projects__heading">Projects</h2>
${body}
</section>`;
}
