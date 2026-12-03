/** The project list of the team workspace. It renders the project section as HTML. */
import { icon } from '#icon-kit';
import { formatDay } from '../lib/dates.js';

/** Returns the text with the characters of HTML escaped. */
function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/** Returns a new list with the pinned projects first. Each group has the newest update first. */
export function sortProjects(projects) {
  return [...projects].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    if (a.updatedOn === b.updatedOn) return 0;
    return a.updatedOn < b.updatedOn ? 1 : -1;
  });
}

/** Returns the summary text of a card. A summary over 96 characters is cut to 95 and ends with an ellipsis. */
export function shortSummary(text) {
  const chars = Array.from(text);
  if (chars.length <= 96) return text;
  return `${chars.slice(0, 95).join('')}…`;
}

/** Returns the HTML of one card. */
function renderCard(project) {
  return `<li class="card" data-project="${escapeHtml(project.id)}">
<span class="card__icon">${icon(project.icon)}</span>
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
