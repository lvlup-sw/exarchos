/** The controls of the page. Each function has the name and the markup of a function of `@example/input-kit`. */

/** Returns the text with each HTML special character as an entity. */
function escapeText(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Returns one row: the label and the control, inside the row element. */
function row(type, name, id, label, control, disabled) {
  const mark = disabled ? ' data-disabled="true"' : '';
  const labelHtml = `<label class="ik-field__label" for="${id}">${escapeText(label)}</label>`;
  return `<div class="ik-field ik-field--${type}" data-kit="${type}" data-field="${name}"${mark}>${labelHtml}${control}</div>`;
}

/** Returns one switch row. */
export function switchField({ id, name, label, checked = false, disabled = false }) {
  const state = `${checked ? ' checked' : ''}${disabled ? ' disabled' : ''}`;
  return row('switch', name, id, label, `<input class="ik-field__control" type="checkbox" role="switch" id="${id}" name="${name}" value="on"${state}>`, disabled);
}

/** Returns one choice row. */
export function choiceField({ id, name, label, options, value, disabled = false }) {
  const items = options.map((option) => `<option value="${option.value}"${option.value === value ? ' selected' : ''}>${escapeText(option.label)}</option>`);
  return row('choice', name, id, label, `<select class="ik-field__control" id="${id}" name="${name}"${disabled ? ' disabled' : ''}>${items.join('')}</select>`, disabled);
}

/** Returns one text row. */
export function textField({ id, name, label, value = '', disabled = false }) {
  const control = `<input class="ik-field__control" type="text" id="${id}" name="${name}" value="${escapeText(value)}"${disabled ? ' disabled' : ''}>`;
  return row('text', name, id, label, control, disabled);
}

/** Returns one button. */
export function actionButton({ name, label, kind = 'secondary', type = 'button' }) {
  return `<button class="ik-button" data-kit="button" data-kind="${kind}" type="${type}" name="${name}">${escapeText(label)}</button>`;
}
