/** A small control kit. Each function returns the HTML of one control, with its label wiring. */

/** The characters that HTML text must not hold, with their entities. */
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

/** Returns the text with each HTML special character as an entity. */
export function escapeHtml(text) {
  return String(text).replace(/[&<>"]/g, (character) => ENTITIES[character]);
}

/** Returns one switch: a checkbox with the switch role, its label and its description. */
export function toggle({ id, name, label, description, checked = false }) {
  const describedBy = `${id}-description`;
  const state = checked ? ' checked' : '';
  const input = `<input class="ck-toggle__input" type="checkbox" role="switch" id="${id}" name="${name}"${state} aria-describedby="${describedBy}">`;
  const labelHtml = `<label class="ck-toggle__label" for="${id}">${escapeHtml(label)}</label>`;
  const descriptionHtml = `<p class="ck-toggle__description" id="${describedBy}">${escapeHtml(description)}</p>`;
  return `<div class="ck-toggle" data-kit="toggle">${input}${labelHtml}${descriptionHtml}</div>`;
}

/** Returns one select with its label. Each option is `{ value, label }`. */
export function select({ id, name, label, options, value }) {
  const items = options.map((option) => {
    const state = option.value === value ? ' selected' : '';
    return `<option value="${escapeHtml(option.value)}"${state}>${escapeHtml(option.label)}</option>`;
  });
  const labelHtml = `<label class="ck-select__label" for="${id}">${escapeHtml(label)}</label>`;
  const selectHtml = `<select class="ck-select__input" id="${id}" name="${name}">${items.join('')}</select>`;
  return `<div class="ck-select" data-kit="select">${labelHtml}${selectHtml}</div>`;
}

/** Returns one button. The variant is `primary` or `quiet`. */
export function button({ name, label, variant = 'quiet', type = 'button' }) {
  const attributes = `data-kit="button" data-variant="${variant}" type="${type}" name="${name}"`;
  return `<button class="ck-button" ${attributes}>${escapeHtml(label)}</button>`;
}
