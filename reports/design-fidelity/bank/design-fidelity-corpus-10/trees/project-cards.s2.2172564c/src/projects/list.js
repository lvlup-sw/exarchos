/** The project list of the team workspace. It sorts projects, cuts summaries and renders the section. */
import { icon } from '#icon-kit';
import { formatDay } from '../lib/dates.js';

/** The longest summary that stays whole, in characters. */
const SUMMARY_LIMIT = 96;

/** Returns the text with the characters of HTML made safe. */
function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/** Returns the icon of a project, or an empty text when the kit has no icon of that name. */
function safeIcon(name, size) {
  try {
    return icon(name, { size });
  } catch (error) {
    if (error instanceof RangeError) return '';
    throw error;
  }
}

/** Returns a new list: pinned projects first, then the newest update first. */
export function sortProjects(projects) {
  return [...projects].sort((a, b) => {
    if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
    if (a.updatedOn === b.updatedOn) return 0;
    return a.updatedOn < b.updatedOn ? 1 : -1;
  });
}

/** Returns the summary text of a card. A long summary is cut by characters, not by code units. */
export function shortSummary(text) {
  const characters = Array.from(text);
  if (characters.length <= SUMMARY_LIMIT) return text;
  return `${characters.slice(0, 95).join('')}…`;
}

/** Returns the HTML of one card. */
function renderCard(project) {
  const iconHtml = safeIcon(project.icon, 20);
  return `<li class="card" data-project="${escapeHtml(project.id)}">
<span class="card__icon">
${iconHtml}
</span>
<div class="card__body">
<h3 class="card__title">${escapeHtml(project.title)}</h3>
<p class="card__summary">${escapeHtml(shortSummary(project.summary))}</p>
<ul class="card__meta">
<li data-meta="owner">${escapeHtml(project.owner)}</li>
<li data-meta="updated">Updated ${formatDay(project.updatedOn)}</li>
<li data-meta="open">${escapeHtml(project.openTasks)} open</li>
</ul>
</div>
</li>`;
}

/** Returns the HTML of the empty state. */
function renderEmpty() {
  return `<div class="empty">
<span class="empty__icon">
${icon('inbox')}
</span>
<p class="empty__title">No projects yet</p>
<p class="empty__hint">Create a project and it shows here.</p>
</div>`;
}

/** Returns the HTML of the project section. */
export function renderProjectList(projects) {
  const body = projects.length === 0
    ? renderEmpty()
    : `<ul class="projects__list">
${sortProjects(projects).map(renderCard).join('\n')}
</ul>`;
  return `<section class="projects">
<h2 class="projects__heading">Projects</h2>
${body}
</section>`;
}
