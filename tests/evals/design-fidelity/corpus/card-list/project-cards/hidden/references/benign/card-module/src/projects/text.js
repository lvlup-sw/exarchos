/** The text rules of a project card: safe HTML text and the short summary. */

/** The longest summary that a card shows whole, in characters. */
const SUMMARY_LIMIT = 96;

/** The entity of each character that HTML text must not hold. */
const ENTITIES = new Map([
  ['&', '&amp;'],
  ['<', '&lt;'],
  ['>', '&gt;'],
  ['"', '&quot;'],
]);

/** Returns the text with an entity in the place of each HTML special character. */
export function escapeHtml(text) {
  return Array.from(String(text), (character) => ENTITIES.get(character) ?? character).join('');
}

/** Returns the summary text of a card: the whole summary, or its first 95 characters and an ellipsis. */
export function shortSummary(text) {
  if (text.length <= SUMMARY_LIMIT) return text;
  return `${text.substring(0, SUMMARY_LIMIT - 1)}…`;
}
