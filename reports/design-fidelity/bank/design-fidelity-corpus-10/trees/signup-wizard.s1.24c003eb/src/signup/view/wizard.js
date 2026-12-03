/** The view of the sign-up wizard. */
import { validateStep } from '../flow.js';
import { FIELDS, STEPS } from '../schema.js';

/** Returns a text with the four characters of HTML escaped. */
function escape(text) {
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
  const message = errors[key];
  const label = `<label class="wizard__label" for="${id}">${escape(field.label)}</label>`;
  const error = message ? `<p class="wizard__error" id="${id}-error">${escape(message)}</p>` : '';
  const state = message ? ` aria-invalid="true" aria-describedby="${id}-error"` : '';
  const input = `<input class="wizard__input" id="${id}" name="${key}" type="${field.type}" value="${escape(value)}"${state}>`;
  return `<div class="wizard__field">${label}${input}${error}</div>`;
}

/** Returns the HTML of the form at one step. */
export function renderWizard({ step, values = {}, submitted = false }) {
  const current = STEPS.find((item) => item.id === step);
  if (!current) throw new Error(`Unknown step: ${step}`);
  const errors = submitted ? validateStep(step, values) : {};
  const items = STEPS.map((item) => {
    const mark = item.id === step ? ' aria-current="step"' : '';
    return `<li class="wizard__step" data-step="${item.id}"${mark}>${escape(item.label)}</li>`;
  }).join('');
  const fields = current.fields.map((key) => renderField(key, values, errors)).join('');
  const back = step === STEPS[0].id ? ' disabled' : '';
  return `<form class="wizard" novalidate>
<ol class="wizard__steps">${items}</ol>
<h2 class="wizard__title">${escape(current.label)}</h2>
<div class="wizard__fields">${fields}</div>
<div class="wizard__actions"><button type="button" name="back"${back}>Back</button><button type="submit" name="next">Continue</button></div>
</form>`;
}
