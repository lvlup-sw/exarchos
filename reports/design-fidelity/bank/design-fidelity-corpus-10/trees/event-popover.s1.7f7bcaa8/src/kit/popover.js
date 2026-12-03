/** The popover of the component kit: a small dialog that belongs to one element of the page. */
import { attributes, escapeHtml } from './html.js';

/** The placements that a popover offers. */
const PLACEMENTS = ['anchored'];

/**
 * Returns one popover. `id` names the dialog, and its title has the id `<id>-title`.
 * `title` is text. `body` and `actions` are HTML, and the caller escapes their text.
 * `placement` is `anchored` to hang the popover off its parent element, or missing for no placement.
 */
export function popover({ id, title, body, actions = '', attrs = {}, placement }) {
  if (placement !== undefined && !PLACEMENTS.includes(placement)) throw new RangeError(`Unknown popover placement: ${placement}`);
  const modifier = placement === undefined ? '' : ` kit-popover--${placement}`;
  const name = escapeHtml(id);
  const foot = actions === '' ? '' : `<div class="kit-popover__actions">${actions}</div>`;
  return `<div class="kit-popover${modifier}" role="dialog" id="${name}" aria-labelledby="${name}-title"${attributes(attrs)}><h3 class="kit-popover__title" id="${name}-title">${escapeHtml(title)}</h3><div class="kit-popover__body">${body}</div>${foot}</div>`;
}
