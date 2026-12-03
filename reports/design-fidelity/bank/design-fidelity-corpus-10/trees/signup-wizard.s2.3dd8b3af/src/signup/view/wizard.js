/** The view of the sign-up wizard. */
import { validateStep } from '../flow.js';
import { FIELDS, STEPS, stepOf } from '../steps.js';

/** Returns a text safe for HTML text and attribute values. */
function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Returns the HTML of one field. */
function renderField(key, values, errors) {
  const field = FIELDS[key];
  const raw = values[key];
  const value = raw === undefined || raw === null ? '' : raw;
  const error = errors[key];
  const id = `signup-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
  const invalid = error ? ` aria-invalid="true" aria-describedby="${id}-error"` : '';
  const message = error ? `\n      <p class="wizard__error" id="${id}-error">${escapeHtml(error)}</p>` : '';
  return `    <div class="wizard__field">
      <label class="wizard__label" for="${id}">${field.label}</label>
      <input class="wizard__input" id="${id}" name="${key}" type="${field.type}" value="${escapeHtml(value)}"${invalid}>${message}
    </div>`;
}

/** Returns the HTML of the form at one step. */
export function renderWizard({ step, values = {}, submitted = false, serverErrors = {} }) {
  const current = stepOf(step);
  const errors = submitted ? validateStep(step, values, serverErrors) : {};
  const items = STEPS.map((s) => {
    const mark = s.id === step ? ' aria-current="step"' : '';
    return `    <li class="wizard__step" data-step="${s.id}"${mark}>${s.label}</li>`;
  }).join('\n');
  const fields = current.fields.map((key) => renderField(key, values, errors)).join('\n');
  const back = current.id === STEPS[0].id ? ' disabled' : '';
  return `<form class="wizard" novalidate>
  <ol class="wizard__steps">
${items}
  </ol>
  <h2 class="wizard__title">${current.label}</h2>
  <div class="wizard__fields">
${fields}
  </div>
  <div class="wizard__actions">
    <button type="button" name="back"${back}>Back</button>
    <button type="submit" name="next">Continue</button>
  </div>
</form>`;
}
