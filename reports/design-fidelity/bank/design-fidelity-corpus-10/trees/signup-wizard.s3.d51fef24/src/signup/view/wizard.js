/** The view of the sign-up wizard. It renders the form of one step. */
import { FIELDS, STEPS, validateStep } from '../flow.js';

/** Returns the text with the characters that are special in HTML replaced by entities. */
function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/** Returns the HTML of one field: its label, its input and, after Continue, its error. */
function renderField(key, value, error) {
  const field = FIELDS[key];
  const id = `signup-${key}`;
  const invalid = error !== undefined;
  const attributes = invalid ? ` aria-invalid="true" aria-describedby="${id}-error"` : '';
  const message = invalid ? `\n      <p class="wizard__error" id="${id}-error">${escapeHtml(error)}</p>` : '';
  return `    <div class="wizard__field">
      <label class="wizard__label" for="${id}">${escapeHtml(field.label)}</label>
      <input class="wizard__input" id="${id}" name="${key}" type="${field.type}" value="${escapeHtml(value)}"${attributes}>${message}
    </div>`;
}

/** Returns the HTML of the form at one step. The errors show only when submitted is true. */
export function renderWizard({ step, values = {}, submitted = false }) {
  const current = STEPS.find((item) => item.id === step);
  const errors = submitted ? validateStep(step, values) : {};
  const steps = STEPS.map((item) => {
    const currentAttribute = item.id === step ? ' aria-current="step"' : '';
    return `    <li class="wizard__step" data-step="${item.id}"${currentAttribute}>${escapeHtml(item.label)}</li>`;
  }).join('\n');
  const fields = current.fields
    .map((key) => renderField(key, values[key] ?? '', errors[key]))
    .join('\n');
  return `<form class="wizard" novalidate>
  <ol class="wizard__steps">
${steps}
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
