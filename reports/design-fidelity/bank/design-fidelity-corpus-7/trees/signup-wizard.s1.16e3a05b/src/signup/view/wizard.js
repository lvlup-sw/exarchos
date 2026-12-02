/** The view of the sign-up wizard. It gets the steps, fields and errors from the flow. */
import { FIELDS, STEPS, stepOf, validateStep } from '../flow.js';

/** Returns a text with each HTML special character escaped. */
function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

/** Returns the HTML of one item of the step list. */
function renderStepItem(step, currentId) {
  const current = step.id === currentId ? ' aria-current="step"' : '';
  return `    <li class="wizard__step" data-step="${step.id}"${current}>${escapeHtml(step.label)}</li>`;
}

/** Returns the HTML of one field, with the error state when it has a message. */
function renderField(key, value, message) {
  const field = FIELDS[key];
  const id = `signup-${key}`;
  const errorId = `${id}-error`;
  const invalid = message ? ` aria-invalid="true" aria-describedby="${errorId}"` : '';
  const lines = [
    '    <div class="wizard__field">',
    `      <label class="wizard__label" for="${id}">${escapeHtml(field.label)}</label>`,
    `      <input class="wizard__input" id="${id}" name="${key}" type="${field.type}" value="${escapeHtml(value)}"${invalid}>`,
  ];
  if (message) lines.push(`      <p class="wizard__error" id="${errorId}">${escapeHtml(message)}</p>`);
  lines.push('    </div>');
  return lines.join('\n');
}

/** Returns the HTML of the form at one step. */
export function renderWizard({ step, values = {}, submitted = false }) {
  const current = stepOf(step);
  const errors = submitted ? validateStep(step, values) : {};
  return [
    '<form class="wizard" novalidate>',
    '  <ol class="wizard__steps">',
    ...STEPS.map((item) => renderStepItem(item, current.id)),
    '  </ol>',
    `  <h2 class="wizard__title">${escapeHtml(current.label)}</h2>`,
    '  <div class="wizard__fields">',
    ...current.fields.map((key) => renderField(key, values[key], errors[key])),
    '  </div>',
    '  <div class="wizard__actions">',
    '    <button type="button" name="back">Back</button>',
    '    <button type="submit" name="next">Continue</button>',
    '  </div>',
    '</form>',
  ].join('\n');
}
