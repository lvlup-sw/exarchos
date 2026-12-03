/** The view of the sign-up wizard. */
import { FIELDS, STEPS, stepOf, validateStep } from '../flow.js';

/** Returns a text with the HTML special characters escaped. */
function escape(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Returns the HTML of one field, with the error state when it has an error. */
function renderField(key, value, error) {
  const field = FIELDS[key];
  const id = `signup-${key}`;
  const errorId = `${id}-error`;
  const invalid = error ? ` aria-invalid="true" aria-describedby="${errorId}"` : '';
  const lines = [
    '    <div class="wizard__field">',
    `      <label class="wizard__label" for="${id}">${escape(field.label)}</label>`,
    `      <input class="wizard__input" id="${id}" name="${key}" type="${field.type}" value="${escape(value)}"${invalid}>`,
  ];
  if (error) lines.push(`      <p class="wizard__error" id="${errorId}">${escape(error)}</p>`);
  lines.push('    </div>');
  return lines.join('\n');
}

/** Returns the HTML of the form at one step. */
export function renderWizard({ step, values = {}, submitted = false }) {
  const current = stepOf(step);
  const data = values ?? {};
  const errors = submitted ? validateStep(step, data) : {};
  const items = STEPS.map((s) => {
    const mark = s.id === current.id ? ' aria-current="step"' : '';
    return `    <li class="wizard__step" data-step="${s.id}"${mark}>${escape(s.label)}</li>`;
  });
  const fields = current.fields.map((key) => renderField(key, data[key], errors[key]));
  return [
    '<form class="wizard" novalidate>',
    '  <ol class="wizard__steps">',
    ...items,
    '  </ol>',
    `  <h2 class="wizard__title">${escape(current.label)}</h2>`,
    '  <div class="wizard__fields">',
    ...fields,
    '  </div>',
    '  <div class="wizard__actions">',
    '    <button type="button" name="back">Back</button>',
    '    <button type="submit" name="next">Continue</button>',
    '  </div>',
    '</form>',
  ].join('\n');
}
