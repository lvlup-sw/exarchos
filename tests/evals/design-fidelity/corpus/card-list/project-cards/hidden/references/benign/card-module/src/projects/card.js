/** The parts of the project section: one card and the empty state. The icon kit draws each icon. */
import { icon } from '#icon-kit';

import { formatDay } from '../lib/dates.js';

import { escapeHtml, shortSummary } from './text.js';

/** Returns the three metadata entries of a project as pairs of key and HTML, in display order. */
function metaEntries(project) {
  return [
    ['owner', escapeHtml(project.owner)],
    ['updated', `Updated ${formatDay(project.updatedOn)}`],
    ['open', `${project.openTasks} open`],
  ];
}

/** Returns the HTML of the card of one project. */
export function projectCard(project) {
  const meta = metaEntries(project)
    .map(([key, content]) => `<li data-meta="${key}">${content}</li>`)
    .join('');
  return `<li class="card" data-project="${escapeHtml(project.id)}">
<span class="card__icon">${icon(project.icon)}</span>
<div class="card__body">
<h3 class="card__title">${escapeHtml(project.title)}</h3>
<p class="card__summary">${escapeHtml(shortSummary(project.summary))}</p>
<ul class="card__meta">${meta}</ul>
</div>
</li>`;
}

/** Returns the HTML of the empty state of the section. */
export function emptyState() {
  return `<div class="empty">
<span class="empty__icon">${icon('inbox')}</span>
<p class="empty__title">No projects yet</p>
<p class="empty__hint">Create a project and it shows here.</p>
</div>`;
}
