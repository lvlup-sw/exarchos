/** The bulk bar of the members screen. */
import { button } from '#ui-kit';

import { escapeHtml } from '../../shared/html.js';

import { COPY } from './copy.js';
import { bulkSummary } from './model.js';

/** The buttons of the bar, in order: the label, the value, the kind and the flag of the summary. */
const ACTIONS = [
  { label: COPY.bulkRole, value: 'role', kind: 'secondary', flag: 'canChangeRole' },
  { label: COPY.bulkRemove, value: 'remove', kind: 'danger', flag: 'canRemove' },
];

/** Returns the bulk bar for a selection, or an empty text when no member is selected. */
export function bulkBar(selection, members, viewer) {
  const summary = bulkSummary(selection, members, viewer);
  if (summary.count < 1) return '';
  const buttons = ACTIONS.map((action) => button({ label: action.label, kind: action.kind, name: 'bulk', value: action.value, disabled: summary[action.flag] !== true }));
  return `<div class="members__bulk" role="toolbar" aria-label="${COPY.bulkLabel}"><span class="members__bulk-count">${escapeHtml(summary.label)}</span>${buttons.join('')}</div>`;
}
