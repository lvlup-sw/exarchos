/**
 * The view of the sign-up wizard. It gets the steps, the fields and the errors from the flow module.
 * The element structure and the class names are those of the mockup.
 */
import { FIELDS, STEPS, stepOf, validateStep } from '../flow.js';

/** The characters that HTML text and a quoted attribute value cannot hold, with their references. */
const HTML_REFERENCES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Returns a text that is safe as HTML text and in a quoted attribute. An absent value gives an empty text. */
function escapeHtml(value) {
  const text = value === undefined || value === null ? '' : String(value);
  return text.replace(/[&<>"']/g, (character) => HTML_REFERENCES[character]);
}

/** Returns one item of the step list. Only the current step has `aria-current`. */
function renderStepItem(step, currentId) {
  const current = step.id === currentId ? ' aria-current="step"' : '';
  return `    <li class="wizard__step" data-step="${escapeHtml(step.id)}"${current}>${escapeHtml(step.label)}</li>`;
}

/** Returns one field: its label, its input and, when `message` is a text, the error state. */
function renderField(key, value, message) {
  const field = FIELDS[key];
  const id = `signup-${escapeHtml(key)}`;
  const hasError = message !== undefined;
  const invalid = hasError ? ` aria-invalid="true" aria-describedby="${id}-error"` : '';
  const lines = [
    '    <div class="wizard__field">',
    `      <label class="wizard__label" for="${id}">${escapeHtml(field.label)}</label>`,
    `      <input class="wizard__input" id="${id}" name="${escapeHtml(key)}" type="${escapeHtml(field.type)}" value="${escapeHtml(value)}"${invalid}>`,
  ];
  if (hasError) lines.push(`      <p class="wizard__error" id="${id}-error">${escapeHtml(message)}</p>`);
  lines.push('    </div>');
  return lines.join('\n');
}

/** Returns the HTML of the form at one step. The error state shows only after the person pressed Continue. */
export function renderWizard({ step, values, submitted }) {
  const current = stepOf(step);
  const shown = values ?? {};
  const errors = submitted ? validateStep(current.id, shown) : {};
  return [
    '<form class="wizard" novalidate>',
    '  <ol class="wizard__steps">',
    ...STEPS.map((item) => renderStepItem(item, current.id)),
    '  </ol>',
    `  <h2 class="wizard__title">${escapeHtml(current.label)}</h2>`,
    '  <div class="wizard__fields">',
    ...current.fields.map((key) => renderField(key, shown[key], errors[key])),
    '  </div>',
    '  <div class="wizard__actions">',
    '    <button type="button" name="back">Back</button>',
    '    <button type="submit" name="next">Continue</button>',
    '  </div>',
    '</form>',
  ].join('\n');
}
