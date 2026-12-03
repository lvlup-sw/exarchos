/** The view of the sign-up wizard. It renders the form of one step. */
import { STEPS, validateStep } from '../flow.js';

/** The input type of each field key that the form shows. */
const INPUT_TYPES = Object.fromEntries(STEPS.flatMap((step) => step.fields.map((field) => [field.key, field.type])));

/** Returns the text with the HTML special characters escaped. */
function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Returns the HTML of one field, with its error message below the input when it has one. */
function renderField(field, value, error) {
  const key = escapeHtml(field.key);
  const invalid = error === undefined ? '' : ' aria-invalid="true" aria-describedby="signup-' + key + '-error"';
  const message = error === undefined ? '' : `\n      <p class="wizard__error" id="signup-${key}-error">${escapeHtml(error)}</p>`;
  return `    <div class="wizard__field">
      <label class="wizard__label" for="signup-${key}">${escapeHtml(field.label)}</label>
      <input class="wizard__input" id="signup-${key}" name="${key}" type="${escapeHtml(INPUT_TYPES[field.key])}" value="${escapeHtml(value)}"${invalid}>${message}
    </div>`;
}

/** Returns the HTML of the form at one step. Errors show only after Continue. */
export function renderWizard({ step, values = {}, submitted = false }) {
  const current = STEPS.find((item) => item.id === step);
  if (current === undefined) throw new RangeError(`Unknown step: ${step}`);
  const errors = submitted ? validateStep(step, values) : {};
  const items = STEPS.map((item) => {
    const attr = item.id === step ? ' aria-current="step"' : '';
    return `    <li class="wizard__step" data-step="${escapeHtml(item.id)}"${attr}>${escapeHtml(item.label)}</li>`;
  }).join('\n');
  const fields = current.fields
    .map((field) => renderField(field, values[field.key] ?? '', errors[field.key]))
    .join('\n');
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
