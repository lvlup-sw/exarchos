/** The view of the sign-up wizard. It returns the HTML of the form at one step. */
import { FIELDS, STEPS, previousStep, validateStep } from '../flow.js';

/** The input type of each field key. */
const INPUT_TYPES = { email: 'email', password: 'password', displayName: 'text', workspaceName: 'text' };

/** Returns a text that is safe in HTML text and in a quoted attribute. */
function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Returns the HTML of one field. */
function renderField(key, values, error) {
  const id = `signup-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
  const invalid = error ? ` aria-invalid="true" aria-describedby="${id}-error"` : '';
  const message = error ? `\n      <p class="wizard__error" id="${id}-error">${escapeHtml(error)}</p>` : '';
  return `    <div class="wizard__field">
      <label class="wizard__label" for="${id}">${escapeHtml(FIELDS[key].label)}</label>
      <input class="wizard__input" id="${id}" name="${key}" type="${INPUT_TYPES[key]}" value="${escapeHtml(values[key])}"${invalid}>${message}
    </div>`;
}

/** Returns the HTML of the form at one step. */
export function renderWizard({ step, values = {}, submitted = false }) {
  const current = STEPS.find((item) => item.id === step);
  if (!current) throw new Error(`Unknown step: ${step}`);
  const errors = submitted ? validateStep(step, values) : {};
  const items = STEPS.map((item) => {
    const aria = item.id === step ? ' aria-current="step"' : '';
    return `    <li class="wizard__step" data-step="${item.id}"${aria}>${escapeHtml(item.label)}</li>`;
  }).join('\n');
  const fields = current.fields.map((key) => renderField(key, values, errors[key])).join('\n');
  const disabled = previousStep(step) === step ? ' disabled' : '';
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
