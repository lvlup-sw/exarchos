/**
 * The view of the sign-up wizard. It writes the element structure of `design/mockup.html`.
 * The steps, the fields and the errors come from `../flow.js`.
 */
import { FIELDS, STEPS, validateStep } from '../flow.js';

/** The characters that have a special function in HTML, and the reference that replaces each one. */
const HTML_REFERENCES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Returns a text that is safe as HTML text and as the value of an attribute in quotation marks. */
function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (character) => HTML_REFERENCES[character]);
}

/** Returns the text that an input shows for one value. An absent value gives an empty text. */
function textOfValue(value) {
  return value === undefined || value === null ? '' : String(value);
}

/** Returns the HTML of one item of the step list. Only the current step gets `aria-current`. */
function renderStepItem(step, currentId) {
  const current = step.id === currentId ? ' aria-current="step"' : '';
  return `    <li class="wizard__step" data-step="${escapeHtml(step.id)}"${current}>${escapeHtml(step.label)}</li>`;
}

/** Returns the HTML of one field. A field with a message shows the error state. */
function renderField(key, value, message) {
  const field = FIELDS[key];
  const id = escapeHtml(`signup-${key}`);
  const errorId = `${id}-error`;
  const invalid = message === undefined ? '' : ` aria-invalid="true" aria-describedby="${errorId}"`;
  const lines = [
    '    <div class="wizard__field">',
    `      <label class="wizard__label" for="${id}">${escapeHtml(field.label)}</label>`,
    `      <input class="wizard__input" id="${id}" name="${escapeHtml(key)}" type="${escapeHtml(field.type)}" value="${escapeHtml(textOfValue(value))}"${invalid}>`,
  ];
  if (message !== undefined) {
    lines.push(`      <p class="wizard__error" id="${errorId}">${escapeHtml(message)}</p>`);
  }
  lines.push('    </div>');
  return lines.join('\n');
}

/** Returns the HTML of the form at one step. The error state shows only when `submitted` is true. */
export function renderWizard({ step, values, submitted } = {}) {
  const current = STEPS.find((candidate) => candidate.id === step);
  if (current === undefined) throw new RangeError(`"${String(step)}" is not a step of the sign-up flow.`);
  const shown = values ?? {};
  const errors = submitted === true ? validateStep(current.id, shown) : {};
  return [
    '<form class="wizard" novalidate>',
    '  <ol class="wizard__steps">',
    ...STEPS.map((candidate) => renderStepItem(candidate, current.id)),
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
    '',
  ].join('\n');
}
