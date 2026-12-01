/** The HTML helper of the sign-up modules. */

/** The characters that HTML text must not hold, with their entities. */
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

/** Returns a text with each HTML special character as an entity. */
export function escapeHtml(text) {
  return String(text).replace(/[&<>"]/g, (character) => ENTITIES[character]);
}
