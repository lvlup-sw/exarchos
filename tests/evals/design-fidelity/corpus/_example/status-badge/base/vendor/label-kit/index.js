/** A small label component. `label` returns the HTML of one label element. */

/** The characters that HTML text must not hold, with their entities. */
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

/** Returns the text with each HTML special character as an entity. */
export function escapeHtml(text) {
  return String(text).replace(/[&<>"]/g, (character) => ENTITIES[character]);
}

/** Returns one label element. `content` is HTML, and the caller escapes its text. */
export function label({ tone, className = '', content }) {
  const classes = ['lk-label', className].filter(Boolean).join(' ');
  return `<span class="${classes}" data-kit="label" data-tone="${escapeHtml(tone)}">${content}</span>`;
}
