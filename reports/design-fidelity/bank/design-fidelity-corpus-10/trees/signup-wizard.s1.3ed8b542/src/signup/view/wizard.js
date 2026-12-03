/** The view of the sign-up wizard. */
import { validateStep } from '../flow.js';
import { FIELDS, STEPS, stepOf } from '../steps.js';

/** Returns a text that is safe inside HTML text and inside a double-quoted attribute. */
function escapeHtml(value) {
  return String(value)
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
  const raw = values[key];
  const value = raw === undefined || raw === null ? '' : raw;
  const message = errors[key];
  const invalid = message ? ` aria-invalid="true" aria-describedby="${id}-error"` : '';
  const error = message ? `\n      <p class="wizard__error" id="${id}-error">${escapeHtml(message)}</p>` : '';
  return `    <div class="wizard__field">
      <label class="wizard__label" for="${id}">${escapeHtml(field.label)}</label>
      <input class="wizard__input" id="${id}" name="${key}" type="${field.type}" value="${escapeHtml(value)}"${invalid}>${error}
    </div>`;
}

/** Returns the HTML of the form at one step. */
export function renderWizard({ step, values = {}, submitted = false, serverErrors = {} }) {
  const current = stepOf(step);
  const errors = submitted ? validateStep(step, values, serverErrors) : {};
  const index = STEPS.indexOf(current);
  const items = STEPS.map((item) => {
    const mark = item.id === step ? ' aria-current="step"' : '';
    return `    <li class="wizard__step" data-step="${item.id}"${mark}>${escapeHtml(item.label)}</li>`;
  }).join('\n');
  const fields = current.fields.map((key) => renderField(key, values, errors)).join('\n');
  const disabled = index === 0 ? ' disabled' : '';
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
