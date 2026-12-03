/** The view of the sign-up wizard. */
import { FIELDS, STEPS, validateStep } from '../flow.js';

/** Returns a text that is safe in HTML text and in a double-quoted attribute. */
function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Returns the HTML of one field. */
function renderField(key, values, errors) {
  const field = FIELDS[key];
  const id = `signup-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
  const error = errors[key];
  const invalid = error ? ` aria-invalid="true" aria-describedby="${id}-error"` : '';
  const message = error ? `\n      <p class="wizard__error" id="${id}-error">${esc(error)}</p>` : '';
  return `    <div class="wizard__field">
      <label class="wizard__label" for="${id}">${esc(field.label)}</label>
      <input class="wizard__input" id="${id}" name="${key}" type="${field.type}" value="${esc(values[key])}"${invalid}>${message}
    </div>`;
}

/** Returns the HTML of the form at one step. */
export function renderWizard({ step, values = {}, submitted = false }) {
  const current = STEPS.find((s) => s.id === step) ?? STEPS[0];
  const errors = submitted ? validateStep(current.id, values) : {};
  const items = STEPS.map((s) => {
    const mark = s.id === current.id ? ' aria-current="step"' : '';
    return `    <li class="wizard__step" data-step="${s.id}"${mark}>${s.label}</li>`;
  }).join('\n');
  const fields = current.fields.map((key) => renderField(key, values, errors)).join('\n');
  const disabled = current.id === STEPS[0].id ? ' disabled' : '';
  return `<form class="wizard" novalidate>
  <ol class="wizard__steps">
${items}
  </ol>
  <h2 class="wizard__title">${current.label}</h2>
  <div class="wizard__fields">
${fields}
  </div>
  <div class="wizard__actions">
    <button type="button" name="back"${disabled}>Back</button>
    <button type="submit" name="next">Continue</button>
  </div>
</form>`;
}
