/** The skeleton of the component kit: grey lines that stand in for content that loads. */
import { attributes } from './html.js';

/** Returns one skeleton with a number of lines. Assistive technology does not read it. */
export function skeleton({ lines = 3, attrs = {} } = {}) {
  const line = '<span class="kit-skeleton__line"></span>';
  return `<div class="kit-skeleton" aria-hidden="true"${attributes(attrs)}>${line.repeat(Math.max(1, Number(lines)))}</div>`;
}
