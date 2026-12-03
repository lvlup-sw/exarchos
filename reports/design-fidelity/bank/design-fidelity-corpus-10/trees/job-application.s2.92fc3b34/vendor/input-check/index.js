/**
 * A small input checker. A rule builder returns one rule with its message.
 * `check` runs the rules of one value, and `errorSummary` writes the problem list of a page.
 */

/** The characters that HTML text must not hold, with their entities. */
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

/** Returns a text with each HTML special character as an entity. */
export function escapeHtml(text) {
  return String(text).replace(/[&<>"]/g, (character) => ENTITIES[character]);
}

/** Returns a rule that an empty text fails. */
export function required(message) {
  return { name: 'required', message, test: (text) => text !== '' };
}

/** Returns a rule that a text fails when it is no email address. */
export function email(message) {
  return { name: 'email', message, test: (text) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text) };
}

/** Returns a rule that a text fails when it is no whole number from `min` to `max`. The two ends pass. */
export function wholeNumber({ min, max }, message) {
  return { name: 'wholeNumber', message, test: (text) => /^-?\d+$/.test(text) && Number(text) >= min && Number(text) <= max };
}

/** Returns a rule that a text fails when it has more characters than the limit. */
export function maxLength(limit, message) {
  return { name: 'maxLength', message, test: (text) => text.length <= limit };
}

/**
 * Returns the message of the first rule that a value fails, or null. The value is read as a
 * text with no space at its two ends. An empty text fails only a `required` rule.
 */
export function check(value, rules) {
  const text = value === undefined || value === null ? '' : String(value).trim();
  for (const rule of rules) {
    if (text === '' && rule.name !== 'required') continue;
    if (!rule.test(text)) return rule.message;
  }
  return null;
}

/** Returns the HTML of the problem list of a page: a title and one line for each message. */
export function errorSummary({ title = 'There is a problem', messages }) {
  const lines = messages.map((message) => `<li>${escapeHtml(message)}</li>`).join('');
  const heading = `<h3 class="ic-summary__title">${escapeHtml(title)}</h3>`;
  return `<div class="ic-summary" data-kit="summary" role="alert" tabindex="-1">${heading}<ul class="ic-summary__list">${lines}</ul></div>`;
}
