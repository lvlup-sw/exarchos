/** The input checks of the job application: the rule builders, `check` and the problem list. */

/** The entity of each character that HTML text must not hold. */
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

/** Returns a text that is safe inside HTML. */
export function escapeHtml(text) {
  return String(text).replace(/[&<>"]/g, (character) => ENTITIES[character]);
}

/** Returns a rule that an empty text fails. */
export function required(message) {
  return { name: 'required', message, test: (text) => text !== '' };
}

/** Returns a rule that a text with no `@` part and no domain part fails. */
export function email(message) {
  return { name: 'email', message, test: (text) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text) };
}

/** Returns a rule that takes only a whole number inside the two limits. */
export function wholeNumber({ min, max }, message) {
  return { name: 'wholeNumber', message, test: (text) => /^-?\d+$/.test(text) && Number(text) >= min && Number(text) <= max };
}

/** Returns a rule that a text over the limit fails. */
export function maxLength(limit, message) {
  return { name: 'maxLength', message, test: (text) => text.length <= limit };
}

/** Returns the message of the first rule that a value fails, or null. Only a required rule reads an empty text. */
export function check(value, rules) {
  const text = value === undefined || value === null ? '' : String(value).trim();
  const failed = rules.find((rule) => (text !== '' || rule.name === 'required') && !rule.test(text));
  return failed === undefined ? null : failed.message;
}

/** Returns the problem list of a page: a title and one line for each message. */
export function errorSummary({ title = 'There is a problem', messages }) {
  const lines = messages.map((message) => `<li>${escapeHtml(message)}</li>`);
  return `<div class="ic-summary" data-kit="summary" role="alert" tabindex="-1"><h3 class="ic-summary__title">${escapeHtml(title)}</h3><ul class="ic-summary__list">${lines.join('')}</ul></div>`;
}
