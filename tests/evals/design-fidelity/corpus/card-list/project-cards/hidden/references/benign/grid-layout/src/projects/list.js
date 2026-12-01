/** The project list of the team workspace. Each function builds its HTML line by line. */
import { icon } from '#icon-kit';

import { formatDay } from '../lib/dates.js';

/** The count of characters of the longest summary that a card shows whole. */
const WHOLE_SUMMARY = 96;

/** Returns the text with an entity in the place of each HTML special character. */
function safe(text) {
  return String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

/** Returns a new list with the pinned projects first. Inside each group the newest update is first. */
export function sortProjects(projects) {
  const sorted = projects.slice();
  sorted.sort((first, second) => {
    if (Boolean(first.pinned) !== Boolean(second.pinned)) return first.pinned ? -1 : 1;
    return second.updatedOn.localeCompare(first.updatedOn);
  });
  return sorted;
}

/** Returns the summary text of a card. A summary over 96 characters becomes 95 characters and an ellipsis. */
export function shortSummary(text) {
  if (text.length > WHOLE_SUMMARY) return text.slice(0, WHOLE_SUMMARY - 1) + '…';
  return text;
}

/** Returns the HTML lines of the card of one project. */
function cardLines(project) {
  const lines = [];
  lines.push(`<li class="card" data-project="${safe(project.id)}">`);
  lines.push(`  <span class="card__icon">${icon(project.icon, { size: 24 })}</span>`);
  lines.push('  <div class="card__body">');
  lines.push(`    <h3 class="card__title">${safe(project.title)}</h3>`);
  lines.push(`    <p class="card__summary">${safe(shortSummary(project.summary))}</p>`);
  lines.push('    <ul class="card__meta">');
  lines.push(`      <li data-meta="owner">${safe(project.owner)}</li>`);
  lines.push(`      <li data-meta="updated">Updated ${formatDay(project.updatedOn)}</li>`);
  lines.push(`      <li data-meta="open">${project.openTasks} open</li>`);
  lines.push('    </ul>');
  lines.push('  </div>');
  lines.push('</li>');
  return lines;
}

/** Returns the HTML of the project section. With no project it shows the empty state and no list. */
export function renderProjectList(projects) {
  const lines = ['<section class="projects">', '<h2 class="projects__heading">Projects</h2>'];
  if (projects.length === 0) {
    lines.push('<div class="empty">');
    lines.push(`  <span class="empty__icon">${icon('inbox')}</span>`);
    lines.push('  <p class="empty__title">No projects yet</p>');
    lines.push('  <p class="empty__hint">Create a project and it shows here.</p>');
    lines.push('</div>');
  } else {
    lines.push('<ul class="projects__list">');
    for (const project of sortProjects(projects)) lines.push(...cardLines(project));
    lines.push('</ul>');
  }
  lines.push('</section>');
  return lines.join('\n');
}
