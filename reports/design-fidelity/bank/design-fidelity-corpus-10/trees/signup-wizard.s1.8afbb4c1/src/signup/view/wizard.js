/** The view of the sign-up wizard. */
import { validateStep } from '../flow.js';
import { FIELDS, STEPS } from '../steps.js';

/** Returns a text that is safe in HTML text and in an attribute. */
function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Returns the HTML of one field. */
function renderField(key, values, errors) {
  const field = FIELDS[key];
  const id = `signup-${key === 'email' ? 'email' : key}`;
  const error = errors[key];
  const input =
    `<input class="wizard__input" id="${id}" name="${key}" type="${field.type}" value="${esc(values[key])}"` +
    (error ? ` aria-invalid="true" aria-describedby="${id}-error"` : '') +
    '>';
  return (
    '    <div class="wizard__field">\n' +
    `      <label class="wizard__label" for="${id}">${field.label}</label>\n` +
    `      ${input}\n` +
    (error ? `      <p class="wizard__error" id="${id}-error">${esc(error)}</p>\n` : '') +
    '    </div>\n'
  );
}

/** Returns the HTML of the form at one step. */
export function renderWizard({ step, values = {}, submitted = false }) {
  const current = STEPS.find((s) => s.id === step);
  const errors = submitted ? validateStep(step, values) : {};
  const items = STEPS.map(
    (s) => `    <li class="wizard__step" data-step="${s.id}"${s.id === step ? ' aria-current="step"' : ''}>${s.label}</li>\n`,
  ).join('');
  return (
    '<form class="wizard" novalidate>\n' +
    `  <ol class="wizard__steps">\n${items}  </ol>\n` +
    `  <h2 class="wizard__title">${current.label}</h2>\n` +
    `  <div class="wizard__fields">\n${current.fields.map((k) => renderField(k, values, errors)).join('')}  </div>\n` +
    '  <div class="wizard__actions">\n' +
    `    <button type="button" name="back"${step === STEPS[0].id ? ' disabled' : ''}>Back</button>\n` +
    '    <button type="submit" name="next">Continue</button>\n' +
    '  </div>\n' +
    '</form>\n'
  );
}
