/** The view of the sign-up wizard. It gets the errors of a step from the flow module. */
import { FIELDS, STEPS, validateStep } from '../flow.js';

/** Returns a text that is safe inside HTML text and inside a quoted attribute. */
function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Returns the HTML of one field. */
function renderField(key, values, error) {
  const field = FIELDS[key];
  const id = `signup-${key}`;
  const value = values[key] === undefined || values[key] === null ? '' : values[key];
  const invalid = error ? ` aria-invalid="true" aria-describedby="${id}-error"` : '';
  const message = error ? `\n      <p class="wizard__error" id="${id}-error">${escapeHtml(error)}</p>` : '';
  return `    <div class="wizard__field">
      <label class="wizard__label" for="${id}">${escapeHtml(field.label)}</label>
      <input class="wizard__input" id="${id}" name="${key}" type="${field.type}" value="${escapeHtml(value)}"${invalid}>${message}
    </div>`;
}

/** Returns the HTML of the form at one step. */
export function renderWizard({ step, values = {}, submitted = false }) {
  const current = STEPS.find((candidate) => candidate.id === step) ?? STEPS[0];
  const errors = submitted ? validateStep(current.id, values) : {};
  const items = STEPS.map((candidate) => {
    const active = candidate.id === current.id ? ' aria-current="step"' : '';
    return `    <li class="wizard__step" data-step="${candidate.id}"${active}>${escapeHtml(candidate.label)}</li>`;
  }).join('\n');
  const fields = current.fields.map((key) => renderField(key, values, errors[key])).join('\n');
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
