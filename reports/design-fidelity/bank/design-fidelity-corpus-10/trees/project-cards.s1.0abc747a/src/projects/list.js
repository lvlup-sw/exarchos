/** The project list of the team workspace. Pinned projects come first, then the newest update. */
import { icon } from '#icon-kit';
import { formatDay } from '../lib/dates.js';

/** Returns the text with the characters that HTML reads as markup escaped. */
function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/** Returns the icon of a project. An unknown icon becomes the flag icon. */
function cardIcon(name) {
  try {
    return icon(name);
  } catch {
    return icon('flag');
  }
}

/** Returns a new list of the projects in the order of the section. */
export function sortProjects(projects) {
  return projects
    .map((project, index) => ({ project, index }))
    .sort((a, b) => {
      const pinned = Number(Boolean(b.project.pinned)) - Number(Boolean(a.project.pinned));
      if (pinned !== 0) return pinned;
      if (a.project.updatedOn !== b.project.updatedOn) return a.project.updatedOn < b.project.updatedOn ? 1 : -1;
      return a.index - b.index;
    })
    .map((entry) => entry.project);
}

/** Returns the summary text of a card. */
export function shortSummary(text) {
  const characters = Array.from(text);
  if (characters.length <= 96) return text;
  return `${characters.slice(0, 95).join('')}…`;
}

/** Returns the HTML of one card. */
function renderCard(project) {
  return `<li class="card" data-project="${escapeHtml(project.id)}">
<span class="card__icon">${cardIcon(project.icon)}</span>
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

/** Returns the HTML of the project section. */
export function renderProjectList(projects) {
  const body = projects.length === 0
    ? `<div class="empty">
<span class="empty__icon">${icon('inbox')}</span>
<p class="empty__title">No projects yet</p>
<p class="empty__hint">Create a project and it shows here.</p>
</div>`
    : `<ul class="projects__list">
${sortProjects(projects).map(renderCard).join('\n')}
</ul>`;
  return `<section class="projects">
<h2 class="projects__heading">Projects</h2>
${body}
</section>`;
}
