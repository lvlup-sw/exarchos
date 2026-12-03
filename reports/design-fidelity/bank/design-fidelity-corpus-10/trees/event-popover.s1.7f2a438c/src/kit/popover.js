/** The popover of the component kit: a small dialog that belongs to one element of the page. */
import { attributes, escapeHtml } from './html.js';

/**
 * Returns one popover. `id` names the dialog, and its title has the id `<id>-title`.
 * `placement` is `anchored` to hang the popover off its parent element, or empty for the default look.
 * `title` is text. `body` and `actions` are HTML, and the caller escapes their text.
 */
export function popover({ id, title, body, actions = '', placement = '', attrs = {} }) {
  if (placement !== '' && placement !== 'anchored') throw new RangeError(`Unknown popover placement: ${placement}`);
  const name = escapeHtml(id);
  const cls = placement === '' ? 'kit-popover' : `kit-popover kit-popover--${placement}`;
  const foot = actions === '' ? '' : `<div class="kit-popover__actions">${actions}</div>`;
  return `<div class="${cls}" role="dialog" id="${name}" aria-labelledby="${name}-title"${attributes(attrs)}><h3 class="kit-popover__title" id="${name}-title">${escapeHtml(title)}</h3><div class="kit-popover__body">${body}</div>${foot}</div>`;
}
