/** The chip of the component kit: a link that selects one option of a set. */
import { attributes, escapeHtml } from './html.js';

/**
 * Returns one chip. `label` and `count` are text. The selected chip has `aria-current="true"`.
 * With a `count`, the chip shows it after the label.
 */
export function chip({ label, href, selected = false, count = null, attrs = {} }) {
  const current = selected ? ' aria-current="true"' : '';
  const tail = count === null ? '' : `<span class="kit-chip__count">${escapeHtml(count)}</span>`;
  return `<a class="kit-chip" href="${escapeHtml(href)}"${current}${attributes(attrs)}><span class="kit-chip__label">${escapeHtml(label)}</span>${tail}</a>`;
}
