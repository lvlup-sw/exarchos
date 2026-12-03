/** The project list of the team workspace. It renders the cards and the empty state. */
import { icon } from '#icon-kit';
import { formatDay } from '../lib/dates.js';

/** The longest summary that a card shows whole, in characters. */
const SUMMARY_LIMIT = 96;

/** Matches an ISO day. */
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Returns the text with the characters of HTML made safe. */
function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/** Returns true when the project has a usable update day. */
function hasDay(project) {
  return typeof project.updatedOn === 'string' && ISO_DAY.test(project.updatedOn);
}

/** Returns a new list: pinned projects first, then the newest update first. Equal projects keep their order. */
export function sortProjects(projects) {
  return [...projects].sort((a, b) => {
    const pin = Number(b.pinned === true) - Number(a.pinned === true);
    if (pin !== 0) return pin;
    if (hasDay(a) && hasDay(b)) return a.updatedOn < b.updatedOn ? 1 : a.updatedOn > b.updatedOn ? -1 : 0;
    return Number(hasDay(b)) - Number(hasDay(a));
  });
}

/** Returns the summary text of a card. It counts Unicode characters, not code units. */
export function shortSummary(text) {
  const chars = Array.from(String(text));
  if (chars.length <= SUMMARY_LIMIT) return chars.join('');
  return `${chars.slice(0, SUMMARY_LIMIT - 1).join('')}…`;
}

/** Returns the icon of a project, or nothing when the name is unknown. */
function iconHtml(name, className) {
  try {
    return `<span class="${className}">${icon(name)}</span>`;
  } catch {
    return '';
  }
}

/** Returns the HTML of one card. */
function renderCard(project) {
  const updated = hasDay(project) ? `Updated ${formatDay(project.updatedOn)}` : 'Updated';
  return `<li class="card" data-project="${escapeHtml(project.id)}">
${iconHtml(project.icon, 'card__icon')}
<div class="card__body">
<h3 class="card__title">${escapeHtml(project.title)}</h3>
<p class="card__summary">${escapeHtml(shortSummary(project.summary))}</p>
<ul class="card__meta">
<li data-meta="owner">${escapeHtml(project.owner)}</li>
<li data-meta="updated">${updated}</li>
<li data-meta="open">${escapeHtml(project.openTasks)} open</li>
</ul>
</div>
</li>`;
}

/** Returns the HTML of the project section. */
export function renderProjectList(projects) {
  const heading = '<h2 class="projects__heading">Projects</h2>';
  if (projects.length === 0) {
    return `<section class="projects">
${heading}
<div class="empty">
${iconHtml('inbox', 'empty__icon')}
<p class="empty__title">No projects yet</p>
<p class="empty__hint">Create a project and it shows here.</p>
</div>
</section>`;
  }
  const cards = sortProjects(projects).map(renderCard).join('\n');
  return `<section class="projects">
${heading}
<ul class="projects__list">
${cards}
</ul>
</section>`;
}
