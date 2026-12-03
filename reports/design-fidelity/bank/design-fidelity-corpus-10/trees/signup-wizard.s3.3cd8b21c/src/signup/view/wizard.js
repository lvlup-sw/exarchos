/** The view of the sign-up wizard. */
import { validateStep } from '../flow.js';
import { FIELDS, STEPS, stepOf } from '../steps.js';

/** Returns a text that is safe in HTML text and in a double-quoted attribute. */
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
  const id = `signup-${key}`;
  const value = values[key] === undefined || values[key] === null ? '' : values[key];
  const error = errors[key];
  const invalid = error === undefined ? '' : ` aria-invalid="true" aria-describedby="${id}-error"`;
  const message = error === undefined ? '' : `\n      <p class="wizard__error" id="${id}-error">${escapeHtml(error)}</p>`;
  return `    <div class="wizard__field">
      <label class="wizard__label" for="${id}">${escapeHtml(field.label)}</label>
      <input class="wizard__input" id="${id}" name="${key}" type="${field.type}" value="${escapeHtml(value)}"${invalid}>${message}
    </div>`;
}

/** Returns the HTML of the form at one step. */
export function renderWizard(state) {
  const { step, values = {}, submitted = false, serverErrors } = state ?? {};
  const current = stepOf(step);
  const safeValues = values ?? {};
  const errors = submitted ? validateStep(current.id, safeValues, serverErrors) : {};
  const items = STEPS.map((entry) => {
    const mark = entry.id === current.id ? ' aria-current="step"' : '';
    return `    <li class="wizard__step" data-step="${entry.id}"${mark}>${escapeHtml(entry.label)}</li>`;
  }).join('\n');
  const fields = current.fields.map((key) => renderField(key, safeValues, errors)).join('\n');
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
