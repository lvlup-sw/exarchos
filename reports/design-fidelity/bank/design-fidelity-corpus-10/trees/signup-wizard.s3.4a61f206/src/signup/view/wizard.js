/** The view of the sign-up wizard. It gets the steps, the fields and the errors from the flow. */
import { FIELDS, STEPS, stepOf, validateStep } from '../flow.js';

/** Returns a text with the HTML special characters escaped. */
function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** Returns the HTML of one field. */
function renderField(key, value, error) {
  const field = FIELDS[key];
  const id = `signup-${key}`;
  const errorId = `${id}-error`;
  const invalid = error ? ` aria-invalid="true" aria-describedby="${errorId}"` : '';
  const lines = [
    '    <div class="wizard__field">',
    `      <label class="wizard__label" for="${id}">${escapeHtml(field.label)}</label>`,
    `      <input class="wizard__input" id="${id}" name="${key}" type="${field.type}" value="${escapeHtml(value)}"${invalid}>`,
  ];
  if (error) lines.push(`      <p class="wizard__error" id="${errorId}">${escapeHtml(error)}</p>`);
  lines.push('    </div>');
  return lines.join('\n');
}

/** Returns the HTML of the form at one step. */
export function renderWizard({ step, values = {}, submitted = false }) {
  const current = stepOf(step);
  const errors = submitted ? validateStep(step, values) : {};
  const steps = STEPS.map((item) => {
    const currentAttr = item.id === current.id ? ' aria-current="step"' : '';
    return `    <li class="wizard__step" data-step="${item.id}"${currentAttr}>${escapeHtml(item.label)}</li>`;
  });
  const fields = current.fields.map((key) => renderField(key, values[key], errors[key]));
  return [
    '<form class="wizard" novalidate>',
    '  <ol class="wizard__steps">',
    ...steps,
    '  </ol>',
    `  <h2 class="wizard__title">${escapeHtml(current.label)}</h2>`,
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
