/** The project list of the team workspace. It renders the cards and the empty state. */
import { icon } from '#icon-kit';
import { formatDay } from '../lib/dates.js';

/** The longest summary that a card shows whole. */
const SUMMARY_LIMIT = 96;

/** The number of characters kept from a summary that is cut. */
const SUMMARY_KEEP = 95;

/** Returns text that is safe inside an HTML element. */
function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/** Returns a new list of the projects in the order of the section. Pinned projects come first. */
export function sortProjects(projects) {
  return [...projects].sort((a, b) => {
    const pinned = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
    if (pinned !== 0) return pinned;
    if (a.updatedOn === b.updatedOn) return 0;
    return a.updatedOn < b.updatedOn ? 1 : -1;
  });
}

/** Returns the summary text of a card. */
export function shortSummary(text) {
  if (text.length <= SUMMARY_LIMIT) return text;
  return `${text.slice(0, SUMMARY_KEEP)}…`;
}

/** Returns the HTML of one card. */
function renderCard(project) {
  return `<li class="card" data-project="${escapeHtml(project.id)}">
<span class="card__icon">
${icon(project.icon, { size: 20 })}
</span>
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
    : `<ul class="projects__list">\n${sortProjects(projects).map(renderCard).join('\n')}\n</ul>`;
  return `<section class="projects">
<h2 class="projects__heading">Projects</h2>
${body}
</section>`;
}
