/** The popover of the component kit: a small dialog that belongs to one element of the page. */
import { attributes, escapeHtml } from './html.js';

/**
 * Returns one popover. `id` names the dialog, and its title has the id `<id>-title`.
 * `anchored` places the popover over the rows below its row on wide screens, and in the flow of its row on narrow screens.
 * The row that holds it is the positioning parent.
 * `title` is text. `body` and `actions` are HTML, and the caller escapes their text.
 */
export function popover({ id, title, body, actions = '', anchored = false, attrs = {} }) {
  const name = escapeHtml(id);
  const foot = actions === '' ? '' : `<div class="kit-popover__actions">${actions}</div>`;
  return `<div class="${anchored ? 'kit-popover kit-popover--anchored' : 'kit-popover'}" role="dialog" id="${name}" aria-labelledby="${name}-title"${attributes(attrs)}><h3 class="kit-popover__title" id="${name}-title">${escapeHtml(title)}</h3><div class="kit-popover__body">${body}</div>${foot}</div>`;
}
