/** The view of the sign-up wizard. It returns the HTML of the form at one step. */
import { FIELDS, STEPS, stepOf, validateStep } from '../flow.js';

/** The HTML entity of each character that is not safe in text or in an attribute value. */
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Returns a text with each unsafe character replaced by its HTML entity. */
function escapeHtml(value) {
  const text = value === undefined || value === null ? '' : String(value);
  return text.replace(/[&<>"']/g, (char) => ENTITIES[char]);
}

/** Returns the HTML of the step list, with `aria-current="step"` on the current step. */
function renderSteps(current) {
  const items = STEPS.map((step) => {
    const currentAttr = step.id === current ? ' aria-current="step"' : '';
    return `    <li class="wizard__step" data-step="${step.id}"${currentAttr}>${escapeHtml(step.label)}</li>`;
  });
  return `  <ol class="wizard__steps">\n${items.join('\n')}\n  </ol>`;
}

/** Returns the HTML of one field. A field with an error has the error message below its input. */
function renderField(key, value, error) {
  const field = FIELDS[key];
  const id = `signup-${key}`;
  const errorId = `${id}-error`;
  const errorAttrs = error ? ` aria-invalid="true" aria-describedby="${errorId}"` : '';
  const lines = [
    '    <div class="wizard__field">',
    `      <label class="wizard__label" for="${id}">${escapeHtml(field.label)}</label>`,
    `      <input class="wizard__input" id="${id}" name="${key}" type="${field.type}" value="${escapeHtml(value)}"${errorAttrs}>`,
  ];
  if (error) lines.push(`      <p class="wizard__error" id="${errorId}">${escapeHtml(error)}</p>`);
  lines.push('    </div>');
  return lines.join('\n');
}

/**
 * Returns the HTML of the form at one step. When `submitted` is true, each field with an
 * error shows the error state. An unknown step id gives an error.
 */
export function renderWizard({ step, values = {}, submitted = false }) {
  const current = stepOf(step);
  const data = values ?? {};
  const errors = submitted ? validateStep(step, data) : {};
  const fields = current.fields.map((key) => renderField(key, data[key], errors[key]));
  return [
    '<form class="wizard" novalidate>',
    renderSteps(step),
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
