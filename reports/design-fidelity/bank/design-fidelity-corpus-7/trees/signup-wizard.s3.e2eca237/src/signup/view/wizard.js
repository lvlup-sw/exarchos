/** The view of the sign-up wizard. It gets the errors of a step from the flow module. */
import { STEPS, stepById, validateStep } from '../flow.js';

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
function renderField(field, values, errors) {
  const id = `signup-${field.key}`;
  const raw = values[field.key];
  const value = raw === undefined || raw === null ? '' : raw;
  const error = errors[field.key];
  const invalid = error ? ` aria-invalid="true" aria-describedby="${id}-error"` : '';
  const message = error ? `\n      <p class="wizard__error" id="${id}-error">${escapeHtml(error)}</p>` : '';
  return `    <div class="wizard__field">
      <label class="wizard__label" for="${id}">${escapeHtml(field.label)}</label>
      <input class="wizard__input" id="${id}" name="${field.key}" type="${field.type}" value="${escapeHtml(value)}"${invalid}>${message}
    </div>`;
}

/** Returns the HTML of the form at one step. */
export function renderWizard({ step, values = {}, submitted = false }) {
  const current = stepById(step);
  const errors = submitted ? validateStep(step, values) : {};
  const items = STEPS.map((item) => {
    const aria = item.id === step ? ' aria-current="step"' : '';
    return `    <li class="wizard__step" data-step="${item.id}"${aria}>${escapeHtml(item.label)}</li>`;
  }).join('\n');
  const fields = current.fields.map((field) => renderField(field, values, errors)).join('\n');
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
</form>
`;
}
