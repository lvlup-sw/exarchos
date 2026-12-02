/**
 * The view of the sign-up wizard. It writes the form of one step as HTML, with the
 * element structure and the class names of the mockup. The flow module supplies the
 * steps and the errors.
 */
import { STEPS, getStep, validateStep } from '../flow.js';

/** The characters that HTML text and attribute values cannot hold as they are. */
const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Returns a value as text that is safe in HTML text and in a quoted attribute. */
function escapeHtml(value) {
  const text = value === undefined || value === null ? '' : String(value);
  return text.replace(/[&<>"']/g, (character) => ESCAPES[character]);
}

/** Returns one item of the step list. The current step has `aria-current="step"`. */
function renderStepItem(step, currentId) {
  const current = step.id === currentId ? ' aria-current="step"' : '';
  return `    <li class="wizard__step" data-step="${escapeHtml(step.id)}"${current}>${escapeHtml(step.label)}</li>`;
}

/** Returns one field: its label, its input, and its message when it has an error. */
function renderField(field, value, error) {
  const id = `signup-${field.key}`;
  const invalid = error === undefined ? '' : ` aria-invalid="true" aria-describedby="${id}-error"`;
  const lines = [
    '    <div class="wizard__field">',
    `      <label class="wizard__label" for="${id}">${escapeHtml(field.label)}</label>`,
    `      <input class="wizard__input" id="${id}" name="${field.key}" type="${field.type}" value="${escapeHtml(value)}"${invalid}>`,
  ];
  if (error !== undefined) {
    lines.push(`      <p class="wizard__error" id="${id}-error">${escapeHtml(error)}</p>`);
  }
  lines.push('    </div>');
  return lines.join('\n');
}

/** Returns the HTML of the form at one step. The error state shows only after Continue. */
export function renderWizard({ step, values, submitted } = {}) {
  const current = getStep(step);
  const shown = values ?? {};
  const errors = submitted ? validateStep(current.id, shown) : {};
  return [
    '<form class="wizard" novalidate>',
    '  <ol class="wizard__steps">',
    ...STEPS.map((item) => renderStepItem(item, current.id)),
    '  </ol>',
    `  <h2 class="wizard__title">${escapeHtml(current.label)}</h2>`,
    '  <div class="wizard__fields">',
    ...current.fields.map((field) => renderField(field, shown[field.key], errors[field.key])),
    '  </div>',
    '  <div class="wizard__actions">',
    '    <button type="button" name="back">Back</button>',
    '    <button type="submit" name="next">Continue</button>',
    '  </div>',
    '</form>',
    '',
  ].join('\n');
}
