/** A small input kit. Each function returns the HTML of one settings row or of one button. */

/** The characters that HTML text must not hold, with their entities. */
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

/** Returns the text with each HTML special character as an entity. */
export function escapeHtml(text) {
  return String(text).replace(/[&<>"]/g, (character) => ENTITIES[character]);
}

/** Returns the start of the opening tag of a row. A disabled row carries the `data-disabled` mark. */
function openRow(tag, type, name, disabled) {
  const mark = disabled ? ' data-disabled="true"' : '';
  return `<${tag} class="ik-field ik-field--${type}" data-kit="${type}" data-field="${name}"${mark}`;
}

/** Returns the hint of a row, or an empty text for a row with no hint. */
function hintOf(hint) {
  return hint === '' ? '' : `<p class="ik-field__hint" role="note">${escapeHtml(hint)}</p>`;
}

/** Returns one switch row: a label and a checkbox with the switch role. A switch that is on sends `on`. */
export function switchField({ id, name, label, checked = false, disabled = false, hint = '' }) {
  const state = `${checked ? ' checked' : ''}${disabled ? ' disabled' : ''}`;
  const control = `<input class="ik-field__control" type="checkbox" role="switch" id="${id}" name="${name}" value="on"${state}>`;
  const labelHtml = `<label class="ik-field__label" for="${id}">${escapeHtml(label)}</label>`;
  return `${openRow('div', 'switch', name, disabled)}>${labelHtml}${control}${hintOf(hint)}</div>`;
}

/** Returns one choice row: a label and a select element. Each option holds a value and a label. */
export function choiceField({ id, name, label, options, value, disabled = false, hint = '' }) {
  const items = options.map((option) => {
    const selected = String(option.value) === String(value) ? ' selected' : '';
    return `<option value="${escapeHtml(option.value)}"${selected}>${escapeHtml(option.label)}</option>`;
  });
  const control = `<select class="ik-field__control" id="${id}" name="${name}"${disabled ? ' disabled' : ''}>${items.join('')}</select>`;
  const labelHtml = `<label class="ik-field__label" for="${id}">${escapeHtml(label)}</label>`;
  return `${openRow('div', 'choice', name, disabled)}>${labelHtml}${control}${hintOf(hint)}</div>`;
}

/** Returns one segmented row: a fieldset with one radio button for each option. */
export function segmentedField({ id, name, label, options, value, disabled = false, hint = '' }) {
  const items = options.map((option) => {
    const checked = String(option.value) === String(value) ? ' checked' : '';
    return `<label class="ik-segment"><input type="radio" name="${name}" value="${escapeHtml(option.value)}"${checked}>${escapeHtml(option.label)}</label>`;
  });
  const legend = `<legend class="ik-field__label">${escapeHtml(label)}</legend>`;
  const control = `<div class="ik-field__control">${items.join('')}</div>`;
  return `${openRow('fieldset', 'segmented', name, disabled)} id="${id}"${disabled ? ' disabled' : ''}>${legend}${control}${hintOf(hint)}</fieldset>`;
}

/** Returns one text row: a label and an input element. */
export function textField({ id, name, label, value = '', type = 'text', disabled = false, hint = '' }) {
  const control = `<input class="ik-field__control" type="${type}" id="${id}" name="${name}" value="${escapeHtml(value)}"${disabled ? ' disabled' : ''}>`;
  const labelHtml = `<label class="ik-field__label" for="${id}">${escapeHtml(label)}</label>`;
  return `${openRow('div', 'text', name, disabled)}>${labelHtml}${control}${hintOf(hint)}</div>`;
}

/** Returns one button. The kind is `primary` or `secondary`. */
export function actionButton({ name, label, kind = 'secondary', type = 'button' }) {
  return `<button class="ik-button" data-kit="button" data-kind="${kind}" type="${type}" name="${name}">${escapeHtml(label)}</button>`;
}
