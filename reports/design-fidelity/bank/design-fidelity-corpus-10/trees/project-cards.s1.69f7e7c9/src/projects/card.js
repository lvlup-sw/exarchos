/** The card of one project and its empty state. The team section and the owner section share them. */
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

/** Returns the summary text of a card. */
export function shortSummary(text) {
  const characters = Array.from(text);
  if (characters.length <= 96) return text;
  return `${characters.slice(0, 95).join('')}…`;
}

/** Returns the HTML of one card. */
export function renderCard(project) {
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

/** Returns the HTML of the empty state. */
export function renderEmptyState() {
  return `<div class="empty">
<span class="empty__icon">${icon('inbox')}</span>
<p class="empty__title">No projects yet</p>
<p class="empty__hint">Create a project and it shows here.</p>
</div>`;
}

/** Returns the HTML of a section with a heading and the cards of the projects in the given order. */
export function renderSection(heading, ordered) {
  const body = ordered.length === 0
    ? renderEmptyState()
    : `<ul class="projects__list">
${ordered.map(renderCard).join('\n')}
</ul>`;
  return `<section class="projects">
<h2 class="projects__heading">${heading}</h2>
${body}
</section>`;
}
