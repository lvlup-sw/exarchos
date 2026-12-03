/** The view of the sign-up wizard. It renders the form of one step as HTML. */
import { STEPS, previousStep, validateStep } from '../flow.js';

/** Returns the text with the characters that are special in HTML replaced. */
function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Returns the id part of a field key, in kebab case. */
function kebab(key) {
  return key.replace(/([A-Z])/g, '-$1').toLowerCase();
}

/**
 * Returns the HTML of the form at one step. `submitted` is true after Continue on that step,
 * and then each field with an error shows its message below the input.
 */
export function renderWizard({ step, values = {}, submitted = false }) {
  const index = STEPS.findIndex((item) => item.id === step);
  if (index < 0) throw new Error(`Unknown step: ${step}`);
  const current = STEPS[index];
  const errors = submitted ? validateStep(step, values) : {};

  const items = STEPS.map((item) => {
    const activeAttr = item.id === step ? ' aria-current="step"' : '';
    return `    <li class="wizard__step" data-step="${item.id}"${activeAttr}>${escapeHtml(item.label)}</li>`;
  }).join('\n');

  const fields = current.fields.map((field) => {
    const id = `signup-${kebab(field.key)}`;
    const error = errors[field.key];
    const invalid = error ? ` aria-invalid="true" aria-describedby="${id}-error"` : '';
    const message = error ? `\n      <p class="wizard__error" id="${id}-error">${escapeHtml(error)}</p>` : '';
    return `    <div class="wizard__field">
      <label class="wizard__label" for="${id}">${escapeHtml(field.label)}</label>
      <input class="wizard__input" id="${id}" name="${field.key}" type="${field.type}" value="${escapeHtml(values[field.key])}"${invalid}>${message}
    </div>`;
  }).join('\n');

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
