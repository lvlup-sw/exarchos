/**
 * The page of the job application. It writes one step with the element structure of the mockup.
 * The package `#input-check` writes the problem list, and `page.css` holds the styles.
 */
import { errorSummary, escapeHtml } from '#input-check';

import { STEPS } from '../config/steps.js';
import { findStep, stepErrors, stepFields } from './form.js';

/** Returns the text that an input shows for a value. A value that is not there gives an empty text. */
function shownValue(value) {
  return value === undefined || value === null ? '' : String(value);
}

/** Returns the HTML of one field. A message puts the field in the error state. */
function renderField(field, value, message) {
  const id = `apply-${field.key}`;
  const hasError = message !== undefined;
  const state = hasError ? ' data-state="error"' : '';
  const inputMode = field.inputMode === undefined ? '' : ` inputmode="${escapeHtml(field.inputMode)}"`;
  const invalid = hasError ? ` aria-invalid="true" aria-describedby="${id}-error"` : '';
  const lines = [
    `    <div class="apply__group" data-field="${escapeHtml(field.key)}"${state}>`,
    `      <label class="apply__label" for="${id}">${escapeHtml(field.label)}</label>`,
  ];
  if (hasError) lines.push(`      <p class="apply__message" id="${id}-error">${escapeHtml(message)}</p>`);
  lines.push(
    `      <input class="apply__input" id="${id}" name="${escapeHtml(field.key)}" type="${escapeHtml(field.type)}"${inputMode} value="${escapeHtml(shownValue(value))}"${invalid}>`,
    '    </div>',
  );
  return lines.join('\n');
}

/** Returns the HTML of one step. The error state and the problem list show only after the person pressed Next. */
export function renderStep({ stepId, values = {}, submitted = false }) {
  const step = findStep(stepId);
  const answers = values ?? {};
  const position = STEPS.indexOf(step) + 1;
  const errors = submitted === true ? stepErrors(step.id, answers) : [];
  const messageOf = new Map(errors.map((error) => [error.field, error.message]));
  const lines = [
    '<section class="apply">',
    `  <p class="apply__progress">Step ${position} of ${STEPS.length}</p>`,
    `  <h2 class="apply__title">${escapeHtml(step.label)}</h2>`,
  ];
  if (errors.length > 0) {
    const summary = errorSummary({ messages: errors.map((error) => error.message) });
    lines.push(`  <div class="apply__summary">${summary}</div>`);
  }
  lines.push('  <form class="apply__form" novalidate>');
  for (const field of stepFields(step.id)) lines.push(renderField(field, answers[field.key], messageOf.get(field.key)));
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
