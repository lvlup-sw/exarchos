/** The view of the sign-up wizard. It renders the form of one step from the step table. */
import { STEPS } from '../steps.js';
import { validateStep } from '../flow.js';

/** Escapes a text for an HTML attribute or element. */
function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Returns the element id of a field, such as `signup-display-name`. */
function fieldId(key) {
  return `signup-${key.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase()}`;
}

/** Returns the HTML of one field, with its error when there is one. */
function renderField(field, value, error) {
  const id = fieldId(field.key);
  const errorHtml = error ? `<p class="wizard__error" id="${id}-error">${escapeHtml(error)}</p>` : '';
  const invalidAttributes = error ? ` aria-invalid="true" aria-describedby="${id}-error"` : '';
  return `    <div class="wizard__field">
      <label class="wizard__label" for="${id}">${escapeHtml(field.label)}</label>
      ${errorHtml}
      <input class="wizard__input" id="${id}" name="${field.key}" type="${field.type}" value="${escapeHtml(value ?? '')}"${invalidAttributes}>
    </div>`;
}

/** Returns the HTML of the form at one step. Errors show only after Continue. */
export function renderWizard({ step, values = {}, submitted = false }) {
  const current = STEPS.find((item) => item.id === step);
  if (!current) throw new Error(`Unknown sign-up step: ${step}`);
  const errors = submitted ? validateStep(step, values) : {};
  const items = STEPS.map((item) => {
    const attributes = item.id === step ? ' aria-current="step"' : '';
    return `    <li class="wizard__step" data-step="${item.id}"${attributes}>${escapeHtml(item.label)}</li>`;
  }).join('\n');
  const fields = current.fields.map((field) => renderField(field, values[field.key], errors[field.key])).join('\n');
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
