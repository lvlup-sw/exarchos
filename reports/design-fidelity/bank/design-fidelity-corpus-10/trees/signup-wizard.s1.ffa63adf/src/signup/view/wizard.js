/** The view of the sign-up wizard. It returns the HTML of the form at one step. */
import { FIELDS, STEPS, stepOf, validateStep } from '../flow.js';

/** Returns a text with the HTML special characters replaced by entities. */
function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** Returns the HTML of one field, with the error state when it has a message. */
function fieldHtml(key, value, message) {
  const field = FIELDS[key];
  const id = `signup-${key}`;
  const text = value === undefined || value === null ? '' : String(value);
  const errorAttrs = message ? ` aria-invalid="true" aria-describedby="${id}-error"` : '';
  const lines = [
    '    <div class="wizard__field">',
    `      <label class="wizard__label" for="${id}">${escapeHtml(field.label)}</label>`,
    `      <input class="wizard__input" id="${id}" name="${key}" type="${field.type}" value="${escapeHtml(text)}"${errorAttrs}>`,
  ];
  if (message) lines.push(`      <p class="wizard__error" id="${id}-error">${escapeHtml(message)}</p>`);
  lines.push('    </div>');
  return lines.join('\n');
}

/** Returns the HTML of the form at one step. */
export function renderWizard({ step, values = {}, submitted = false }) {
  const current = stepOf(step);
  const data = values ?? {};
  const errors = submitted ? validateStep(step, data) : {};
  const items = STEPS.map((s) => {
    const currentAttr = s.id === current.id ? ' aria-current="step"' : '';
    return `    <li class="wizard__step" data-step="${s.id}"${currentAttr}>${escapeHtml(s.label)}</li>`;
  });
  const fields = current.fields.map((key) => fieldHtml(key, data[key], errors[key]));
  const backDisabled = current.id === STEPS[0].id ? ' disabled' : '';
  return [
    '<form class="wizard" novalidate>',
    '  <ol class="wizard__steps">',
    ...items,
    '  </ol>',
    `  <h2 class="wizard__title">${escapeHtml(current.label)}</h2>`,
    '  <div class="wizard__fields">',
    ...fields,
    '  </div>',
    '  <div class="wizard__actions">',
    `    <button type="button" name="back"${backDisabled}>Back</button>`,
    '    <button type="submit" name="next">Continue</button>',
    '  </div>',
    '</form>',
  ].join('\n');
}
