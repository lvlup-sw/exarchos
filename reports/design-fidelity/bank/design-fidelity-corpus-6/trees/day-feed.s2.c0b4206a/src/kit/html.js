/** The HTML helpers of the component kit: text escape and attribute lists. */

/** The characters that HTML text and attribute values must not hold, with their entities. */
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Returns a value as text with each HTML special character as an entity. */
export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ENTITIES[character]);
}

/**
 * Returns the attributes of an element as text with a space before each one.
 * A value of `true` gives the name alone. A value of `false`, `null` or `undefined` gives nothing.
 */
export function attributes(attrs = {}) {
  return Object.entries(attrs)
    .filter(([, value]) => value !== false && value !== null && value !== undefined)
    .map(([name, value]) => (value === true ? ` ${name}` : ` ${name}="${escapeHtml(value)}"`))
    .join('');
}
