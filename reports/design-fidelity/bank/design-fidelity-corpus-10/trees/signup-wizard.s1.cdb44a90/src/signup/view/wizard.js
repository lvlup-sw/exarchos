/** The view of the sign-up wizard: the HTML of the form at one step. */
import { previousStep, STEPS, validateStep } from '../flow.js';

/** Returns a text with the characters that are special in HTML replaced by entities. */
function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Returns the element id of a field from its key, such as signup-display-name. */
function idOf(key) {
  return `signup-${key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;
}

/** Returns the HTML of one field, with its error below the input when it has one. */
function renderField(field, values, errors) {
  const id = idOf(field.key);
  const error = errors[field.key];
  const invalid = error ? ` aria-invalid="true" aria-describedby="${id}-error"` : '';
  const message = error ? `\n      <p class="wizard__error" id="${id}-error">${escapeHtml(error)}</p>` : '';
  return `    <div class="wizard__field">
      <label class="wizard__label" for="${id}">${escapeHtml(field.label)}</label>
      <input class="wizard__input" id="${id}" name="${field.key}" type="${field.type}" value="${escapeHtml(values[field.key] ?? '')}"${invalid}>${message}
    </div>`;
}

/** Returns the HTML of the form at one step. Errors show only after Continue, when submitted is true. */
export function renderWizard({ step, values = {}, submitted = false }) {
  const current = STEPS.find((item) => item.id === step);
  if (!current) throw new Error(`unknown step: ${step}`);
  const errors = submitted ? validateStep(step, values) : {};
  const items = STEPS.map((item) => {
    const attr = item.id === step ? ' aria-current="step"' : '';
    return `    <li class="wizard__step" data-step="${item.id}"${attr}>${escapeHtml(item.label)}</li>`;
  }).join('\n');
  const fields = current.fields.map((field) => renderField(field, values, errors)).join('\n');
  const backDisabled = previousStep(step) === step ? ' disabled' : '';
  return `<form class="wizard" novalidate>
  <ol class="wizard__steps">
${items}
  </ol>
  <h2 class="wizard__title">${escapeHtml(current.label)}</h2>
  <div class="wizard__fields">
${fields}
  </div>
  <div class="wizard__actions">
    <button type="button" name="back"${backDisabled}>Back</button>
    <button type="submit" name="next">Continue</button>
  </div>
</form>`;
}
