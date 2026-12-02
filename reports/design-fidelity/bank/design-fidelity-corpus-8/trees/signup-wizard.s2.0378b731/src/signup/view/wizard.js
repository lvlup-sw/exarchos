/** The view of the sign-up wizard. It gets the steps, the fields and the errors from the flow. */
import { FIELDS, STEPS, stepOf, validateStep } from '../flow.js';

/** The replacement of each character that is not safe in HTML text or in an attribute value. */
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Returns a text with each unsafe HTML character replaced by its entity. */
function escape(value) {
  const text = value === undefined || value === null ? '' : String(value);
  return text.replace(/[&<>"']/g, (char) => ENTITIES[char]);
}

/** Returns the HTML of one item of the step list. */
function renderStepItem(step, currentId) {
  const current = step.id === currentId ? ' aria-current="step"' : '';
  return `    <li class="wizard__step" data-step="${escape(step.id)}"${current}>${escape(step.label)}</li>`;
}

/** Returns the HTML of one field, with its error state when it has a message. */
function renderField(key, value, message) {
  const field = FIELDS[key];
  const id = `signup-${key}`;
  const errorId = `${id}-error`;
  const invalid = message ? ` aria-invalid="true" aria-describedby="${errorId}"` : '';
  const lines = [
    '    <div class="wizard__field">',
    `      <label class="wizard__label" for="${id}">${escape(field.label)}</label>`,
    `      <input class="wizard__input" id="${id}" name="${key}" type="${field.type}" value="${escape(value)}"${invalid}>`,
  ];
  if (message) lines.push(`      <p class="wizard__error" id="${errorId}">${escape(message)}</p>`);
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
    `  <h2 class="wizard__title">${escape(current.label)}</h2>`,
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
