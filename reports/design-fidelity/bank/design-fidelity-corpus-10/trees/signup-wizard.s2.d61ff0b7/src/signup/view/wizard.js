/** The view of the sign-up wizard. It renders the form of one step. */
import { FIELDS, STEPS, validateStep } from '../flow.js';

/** Returns the text with the characters that are special in HTML escaped. */
function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Returns the HTML of one field: its label, its input, and its error when shown. */
function renderField(key, values, errors) {
  const field = FIELDS[key];
  const id = `signup-${key}`;
  const error = errors[key];
  const invalid = error ? ` aria-invalid="true" aria-describedby="${id}-error"` : '';
  const message = error ? `\n      <p class="wizard__error" id="${id}-error">${escapeHtml(error)}</p>` : '';
  return `    <div class="wizard__field">
      <label class="wizard__label" for="${id}">${escapeHtml(field.label)}</label>
      <input class="wizard__input" id="${id}" name="${key}" type="${field.type}" value="${escapeHtml(values[key] ?? '')}"${invalid}>${message}
    </div>`;
}

/** Returns the HTML of the form at one step. Errors show only after Continue was pressed. */
export function renderWizard({ step, values = {}, submitted = false }) {
  const current = STEPS.find((item) => item.id === step);
  if (!current) throw new Error(`Unknown step: ${step}`);
  const errors = submitted ? validateStep(step, values) : {};
  const items = STEPS.map((item) => {
    const attribute = item.id === step ? ' aria-current="step"' : '';
    return `    <li class="wizard__step" data-step="${item.id}"${attribute}>${escapeHtml(item.label)}</li>`;
  }).join('\n');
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
