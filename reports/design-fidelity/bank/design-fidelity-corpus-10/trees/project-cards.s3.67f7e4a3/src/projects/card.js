/** The shared project card. The team section and the owner section both draw it. */
import { icon } from '#icon-kit';
import { formatDay } from '../lib/dates.js';

/** Returns the text with the characters of HTML escaped. */
function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Returns the summary text of a card. */
export function shortSummary(text) {
  return text.length <= 96 ? text : `${text.slice(0, 95)}…`;
}

/** Returns the HTML of one card. */
export function renderCard(project) {
  return `<li class="card" data-project="${escapeHtml(project.id)}">
<span class="card__icon">${icon(project.icon)}</span>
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

