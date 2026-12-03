/** The badge of the component kit: a short status label with a tone. */
import { attributes, escapeHtml } from './html.js';

/** The tones of a badge. */
const TONES = ['neutral', 'success', 'warning', 'danger'];

/** Returns one badge. `label` is text. An unknown tone throws a RangeError. */
export function badge({ label, tone = 'neutral', attrs = {} }) {
  if (!TONES.includes(tone)) throw new RangeError(`unknown badge tone: ${String(tone)}`);
  return `<span class="kit-badge kit-badge--${tone}"${attributes(attrs)}>${escapeHtml(label)}</span>`;
}
