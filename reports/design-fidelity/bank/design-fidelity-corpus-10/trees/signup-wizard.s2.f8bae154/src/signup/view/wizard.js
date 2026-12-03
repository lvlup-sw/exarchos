/** The view of the sign-up wizard. */

import { FIELDS, STEPS, stepOf, validateStep } from '../flow.js';

/** Returns the text with its HTML special characters escaped. */
function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Returns the HTML of one field: its label, its input and, with an error, its message below the input. */
function renderField(key, value, error) {
  const field = FIELDS[key];
  const id = `signup-${key}`;
  const errorAttrs = error === undefined ? '' : ` aria-invalid="true" aria-describedby="${id}-error"`;
  const message = error === undefined ? '' : `\n      <p class="wizard__error" id="${id}-error">${escapeHtml(error)}</p>`;
  return `    <div class="wizard__field">
      <label class="wizard__label" for="${id}">${escapeHtml(field.label)}</label>
      <input class="wizard__input" id="${id}" name="${key}" type="${field.type}" value="${escapeHtml(value ?? '')}"${errorAttrs}>${message}
    </div>`;
}

/** Returns the HTML of the form at one step. Errors show only after Continue was pressed. */
export function renderWizard({ step, values = {}, submitted = false }) {
  const current = stepOf(step);
  const errors = submitted ? validateStep(step, values) : {};
  const items = STEPS.map((item) => {
    const currentAttr = item.id === step ? ' aria-current="step"' : '';
    return `    <li class="wizard__step" data-step="${item.id}"${currentAttr}>${escapeHtml(item.label)}</li>`;
  }).join('\n');
  const fields = current.fields.map((key) => renderField(key, values[key], errors[key])).join('\n');
  const backDisabled = STEPS.indexOf(current) === 0 ? ' disabled' : '';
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
