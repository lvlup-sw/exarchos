/** The form kit, `@example/form-kit`. This local module gives the same `field` and `button` functions. */

/** The characters that HTML text must not hold, with their entities. */
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

/** Returns the text with each HTML special character as an entity. */
export function escapeHtml(text) {
  return String(text).replace(/[&<>"]/g, (character) => ENTITIES[character]);
}

/** Returns one text field: a label, an input, and an optional hint that the input points to. */
export function field({ id, name, label, value = '', type = 'text', hint = '' }) {
  const hintId = `${id}-hint`;
  const describedBy = hint === '' ? '' : ` aria-describedby="${hintId}"`;
  const hintHtml = hint === '' ? '' : `<p class="fk-field__hint" id="${hintId}">${escapeHtml(hint)}</p>`;
  const labelHtml = `<label class="fk-field__label" for="${id}">${escapeHtml(label)}</label>`;
  const inputHtml = `<input class="fk-field__input" id="${id}" name="${name}" type="${type}" value="${escapeHtml(value)}"${describedBy}>`;
  return `<div class="fk-field" data-kit="field">${labelHtml}${inputHtml}${hintHtml}</div>`;
}

/** Returns one button. The variant is `primary` or `quiet`. */
export function button({ name, label, variant = 'quiet', type = 'button' }) {
  const attributes = `data-kit="button" data-variant="${variant}" type="${type}" name="${name}"`;
  return `<button class="fk-button" ${attributes}>${escapeHtml(label)}</button>`;
}
