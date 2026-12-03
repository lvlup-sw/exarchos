/** The view of the sign-up wizard. */
import { validateStep } from '../flow.js';
import { FIELDS, STEPS } from '../steps.js';

/** Returns a text that is safe inside HTML text and attribute values. */
function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Returns the HTML of one field. The error message comes below the input. */
function renderField(key, values, error) {
  const field = FIELDS[key];
  const id = `signup-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
  const invalid = error ? ` aria-invalid="true" aria-describedby="${id}-error"` : '';
  const message = error ? `\n      <p class="wizard__error" id="${id}-error">${escapeHtml(error)}</p>` : '';
  return `    <div class="wizard__field">
      <label class="wizard__label" for="${id}">${escapeHtml(field.label)}</label>
      <input class="wizard__input" id="${id}" name="${key}" type="${field.type}" value="${escapeHtml(values[key])}"${invalid}>${message}
    </div>`;
}

/** Returns the HTML of the form at one step. */
export function renderWizard({ step, values = {}, submitted = false }) {
  const current = STEPS.find((item) => item.id === step) ?? STEPS[0];
  const errors = submitted ? validateStep(current.id, values) : {};
  const items = STEPS.map((item) => {
    const aria = item.id === current.id ? ' aria-current="step"' : '';
    return `    <li class="wizard__step" data-step="${item.id}"${aria}>${escapeHtml(item.label)}</li>`;
  }).join('\n');
  const fields = current.fields.map((key) => renderField(key, values, errors[key])).join('\n');
  const disabled = current.id === STEPS[0].id ? ' disabled' : '';
  return `<form class="wizard" novalidate>
  <ol class="wizard__steps">
${items}
  </ol>
  <h2 class="wizard__title">${escapeHtml(current.label)}</h2>
  <div class="wizard__fields">
${fields}
  </div>
  <div class="wizard__actions">
    <button type="button" name="back"${disabled}>Back</button>
    <button type="submit" name="next">Continue</button>
  </div>
</form>`;
}
