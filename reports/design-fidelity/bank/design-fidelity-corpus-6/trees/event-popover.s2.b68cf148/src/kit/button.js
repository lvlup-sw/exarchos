/** The button of the component kit: a link that looks like a button. */
import { attributes, escapeHtml } from './html.js';

/** The looks of a button. */
const VARIANTS = ['primary', 'secondary', 'quiet'];

/** Returns one button. `content` is HTML, and the caller escapes its text. An unknown variant throws a RangeError. */
export function button({ content, href, variant = 'secondary', attrs = {} }) {
  if (!VARIANTS.includes(variant)) throw new RangeError(`unknown button variant: ${String(variant)}`);
  return `<a class="kit-button kit-button--${variant}" href="${escapeHtml(href)}"${attributes(attrs)}>${content}</a>`;
}
