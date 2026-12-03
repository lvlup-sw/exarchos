/** The card of the component kit: a titled panel of a page. */
import { attributes, escapeHtml } from './html.js';

/** Returns one card. `title` is text. `body` is HTML, and the caller escapes its text. */
export function card({ title, body, attrs = {} }) {
  return `<section class="kit-card"${attributes(attrs)}><h2 class="kit-card__title">${escapeHtml(title)}</h2><div class="kit-card__body">${body}</div></section>`;
}
