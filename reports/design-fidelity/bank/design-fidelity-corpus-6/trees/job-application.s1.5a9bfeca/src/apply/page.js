/** The page of the job application. One step is one page, and `page.css` holds its styles. */
import { errorSummary, escapeHtml } from '#input-check';

import { STEPS } from '../config/steps.js';
import { stepErrors, stepFields } from './form.js';

/** Returns the HTML of one field: its label, its message when it has an error, and its input. */
function renderField(field, value, message) {
  const id = `apply-${field.key}`;
  const hasError = message !== undefined;
  const state = hasError ? ' data-state="error"' : '';
  const inputMode = field.inputMode === undefined ? '' : ` inputmode="${field.inputMode}"`;
  const invalid = hasError ? ` aria-invalid="true" aria-describedby="${id}-error"` : '';
  const text = value === undefined || value === null ? '' : String(value);
  const lines = [
    `    <div class="apply__group" data-field="${field.key}"${state}>`,
    `      <label class="apply__label" for="${id}">${escapeHtml(field.label)}</label>`,
  ];
  if (hasError) lines.push(`      <p class="apply__message" id="${id}-error">${escapeHtml(message)}</p>`);
  lines.push(
    `      <input class="apply__input" id="${id}" name="${field.key}" type="${field.type}"${inputMode} value="${escapeHtml(text)}"${invalid}>`,
    '    </div>',
  );
  return lines.join('\n');
}

/** Returns the HTML of one step. The error state shows only after the person pressed Next. */
export function renderStep({ stepId, values, submitted }) {
  const index = STEPS.findIndex((step) => step.id === stepId);
  if (index === -1) throw new RangeError(`The form has no step with the id ${JSON.stringify(stepId)}`);
  const answers = values ?? {};
  const errors = submitted ? stepErrors(stepId, answers) : [];
  const messages = new Map(errors.map((error) => [error.field, error.message]));
  const lines = [
    '<section class="apply">',
    `  <p class="apply__progress">Step ${index + 1} of ${STEPS.length}</p>`,
    `  <h2 class="apply__title">${escapeHtml(STEPS[index].label)}</h2>`,
  ];
  if (errors.length > 0) {
    const summary = errorSummary({ messages: errors.map((error) => error.message) });
    lines.push(`  <div class="apply__summary">${summary}</div>`);
  }
  lines.push('  <form class="apply__form" novalidate>');
  for (const field of stepFields(stepId)) lines.push(renderField(field, answers[field.key], messages.get(field.key)));
  lines.push(
    '    <div class="apply__nav">',
    '      <button type="button" name="back">Back</button>',
    '      <button type="submit" name="next">Next</button>',
    '    </div>',
    '  </form>',
    '</section>',
  );
  return lines.join('\n');
}
