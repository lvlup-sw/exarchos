/**
 * The page of the job application. One step is one page with the progress line, the title,
 * the problem list, the fields and the two buttons. The page shows an error only after Next.
 */
import { errorSummary, escapeHtml } from '#input-check';

import { STEPS } from '../config/steps.js';
import { stepErrors, stepFields } from './form.js';

/** Returns the HTML of one field. A message puts the field in the error state. */
function renderField(field, value, message) {
  const id = `apply-${field.key}`;
  const text = value === undefined || value === null ? '' : String(value);
  const hasError = message !== undefined;
  const state = hasError ? ' data-state="error"' : '';
  const mode = field.inputMode === undefined ? '' : ` inputmode="${escapeHtml(field.inputMode)}"`;
  const invalid = hasError ? ` aria-invalid="true" aria-describedby="${id}-error"` : '';
  const lines = [
    `    <div class="apply__group" data-field="${escapeHtml(field.key)}"${state}>`,
    `      <label class="apply__label" for="${id}">${escapeHtml(field.label)}</label>`,
  ];
  if (hasError) lines.push(`      <p class="apply__message" id="${id}-error">${escapeHtml(message)}</p>`);
  lines.push(
    `      <input class="apply__input" id="${id}" name="${escapeHtml(field.key)}" type="${escapeHtml(field.type)}" value="${escapeHtml(text)}"${invalid}${mode}>`,
    '    </div>',
  );
  return lines.join('\n');
}

/** Returns the HTML of one step. `submitted` is true after the person pressed Next on that step. */
export function renderStep({ stepId, values, submitted }) {
  const index = STEPS.findIndex((step) => step.id === stepId);
  if (index === -1) throw new RangeError(`The form has no step with the id ${JSON.stringify(stepId)}`);
  const answers = values ?? {};
  const errors = submitted === true ? stepErrors(stepId, answers) : [];
  const messageOf = new Map(errors.map((error) => [error.field, error.message]));
  const lines = [
    '<section class="apply">',
    `  <p class="apply__progress">Step ${index + 1} of ${STEPS.length}</p>`,
    `  <h2 class="apply__title">${escapeHtml(STEPS[index].label)}</h2>`,
  ];
  if (errors.length > 0) {
    const summary = errorSummary({ messages: errors.map((error) => error.message) });
    lines.push('  <div class="apply__summary">', `    ${summary}`, '  </div>');
  }
  lines.push('  <form class="apply__form" novalidate>');
  for (const field of stepFields(stepId)) lines.push(renderField(field, answers[field.key], messageOf.get(field.key)));
  lines.push(
    '    <div class="apply__nav">',
    '      <button type="button" name="back">Back</button>',
    '      <button type="submit" name="next">Next</button>',
    '    </div>',
    '  </form>',
    '</section>',
  );
  return `${lines.join('\n')}\n`;
}
