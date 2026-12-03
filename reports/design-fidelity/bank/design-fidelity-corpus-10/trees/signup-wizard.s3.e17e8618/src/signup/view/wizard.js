/** The view of the sign-up wizard. */
import { validateStep } from '../flow.js';
import { FIELDS, STEPS } from '../steps.js';

/** Returns a text safe for HTML text and attribute values. */
function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Returns the HTML of one field. */
function renderField(key, values, errors) {
  const field = FIELDS[key];
  const id = `signup-${key}`;
  const message = errors[key];
  const input = `<input class="wizard__input" id="${id}" name="${key}" type="${field.type}" value="${esc(values[key])}"${
    message ? ` aria-invalid="true" aria-describedby="${id}-error"` : ''
  }>`;
  const error = message ? `\n      <p class="wizard__error" id="${id}-error">${esc(message)}</p>` : '';
  return `    <div class="wizard__field">
      <label class="wizard__label" for="${id}">${esc(field.label)}</label>
      ${input}${error}
    </div>`;
}

/** Returns the HTML of the form at one step. */
export function renderWizard({ step, values = {}, submitted = false }) {
  const current = STEPS.find((s) => s.id === step) ?? STEPS[0];
  const errors = submitted ? validateStep(current.id, values) : {};
  const items = STEPS.map(
    (s) => `    <li class="wizard__step" data-step="${s.id}"${s.id === current.id ? ' aria-current="step"' : ''}>${s.label}</li>`,
  ).join('\n');
  const fields = current.fields.map((key) => renderField(key, values, errors)).join('\n');
  return `<form class="wizard" novalidate>
  <ol class="wizard__steps">
${items}
  </ol>
  <h2 class="wizard__title">${current.label}</h2>
  <div class="wizard__fields">
${fields}
  </div>
  <div class="wizard__actions">
    <button type="button" name="back">Back</button>
    <button type="submit" name="next">Continue</button>
  </div>
</form>`;
}
