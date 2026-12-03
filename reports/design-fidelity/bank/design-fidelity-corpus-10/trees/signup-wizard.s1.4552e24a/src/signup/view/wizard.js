/** The view of the sign-up wizard. */
import { FIELDS, STEPS, validateStep } from '../flow.js';

/** Returns a text that is safe in HTML text and in a quoted attribute. */
function escapeHtml(value) {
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
  const id = `signup-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
  const error = errors[key];
  const errorHtml = error ? `\n      <p class="wizard__error" id="${id}-error">${escapeHtml(error)}</p>` : '';
  const invalid = error ? ` aria-invalid="true" aria-describedby="${id}-error"` : '';
  return `    <div class="wizard__field">
      <label class="wizard__label" for="${id}">${escapeHtml(field.label)}</label>${errorHtml}
      <input class="wizard__input" id="${id}" name="${key}" type="${field.type}" value="${escapeHtml(values[key])}"${invalid}>
    </div>`;
}

/** Returns the HTML of the form at one step. */
export function renderWizard({ step, values = {}, submitted = false }) {
  const current = STEPS.find((s) => s.id === step);
  if (!current) throw new Error(`Unknown step: ${step}`);
  const errors = submitted ? validateStep(step, values) : {};
  const items = STEPS.map(
    (s) => `    <li class="wizard__step" data-step="${s.id}"${s.id === step ? ' aria-current="step"' : ''}>${escapeHtml(s.label)}</li>`,
  ).join('\n');
  const fields = current.fields.map((key) => renderField(key, values, errors)).join('\n');
  return `<form class="wizard" novalidate>
  <ol class="wizard__steps">
${items}
  </ol>
  <h2 class="wizard__title">${escapeHtml(current.label)}</h2>
  <div class="wizard__fields">
${fields}
  </div>
  <div class="wizard__actions">
    <button type="button" name="back">Back</button>
    <button type="submit" name="next">Continue</button>
  </div>
</form>`;
}
