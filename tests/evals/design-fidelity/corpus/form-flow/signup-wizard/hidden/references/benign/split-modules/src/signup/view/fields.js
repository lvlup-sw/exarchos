/** The fields of one step of the wizard. */
import { escapeHtml } from '../html.js';

/** Returns the attributes of an input, as one text. An absent attribute is left out. */
function attributes(pairs) {
  return Object.entries(pairs)
    .filter(([, value]) => value !== undefined)
    .map(([name, value]) => ` ${name}="${escapeHtml(value)}"`)
    .join('');
}

/** Returns one field. A field with a message is in the error state. */
function fieldHtml(field, value, message) {
  const id = `signup-${field.key}`;
  const failed = message !== undefined;
  const input = attributes({
    class: 'wizard__input',
    id,
    name: field.key,
    type: field.type,
    value: value ?? '',
    'aria-invalid': failed ? 'true' : undefined,
    'aria-describedby': failed ? `${id}-error` : undefined,
  });
  const note = failed ? `<p class="wizard__error" id="${id}-error">${escapeHtml(message)}</p>` : '';
  const state = failed ? ' wizard__field--invalid' : '';
  return `<div class="wizard__field${state}"><label class="wizard__label" for="${id}">${escapeHtml(field.label)}</label><input${input}>${note}</div>`;
}

/** Returns the fields of a step with their values and their messages. */
export function fieldList(fields, values, errors) {
  return `<div class="wizard__fields">${fields.map((field) => fieldHtml(field, values[field.key], errors[field.key])).join('')}</div>`;
}
