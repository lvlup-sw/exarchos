/** The page of the job application. It renders one step with its fields, and its errors after Next. */
import { errorSummary, escapeHtml } from '#input-check';
import { STEPS } from '../config/steps.js';
import { STEP_FIELDS, stepErrors } from './form.js';

/** Returns the HTML of one step. */
export function renderStep({ stepId, values = {}, submitted = false }) {
  const index = STEPS.findIndex((step) => step.id === stepId);
  if (index === -1) throw new Error(`Unknown step: ${stepId}`);
  const step = STEPS[index];
  const errors = submitted ? stepErrors(stepId, values) : [];
  const messages = new Map(errors.map((error) => [error.field, error.message]));
  const summary =
    errors.length > 0
      ? `<div class="apply__summary">${errorSummary({ messages: errors.map((error) => error.message) })}</div>`
      : '';
  const fields = STEP_FIELDS[stepId].map((field) => renderField(field, values[field.key], messages.get(field.key))).join('');
  return [
    '<section class="apply">',
    `<p class="apply__progress">Step ${index + 1} of ${STEPS.length}</p>`,
    `<h2 class="apply__title">${escapeHtml(step.label)}</h2>`,
    summary,
    '<form class="apply__form" novalidate>',
    fields,
    '<div class="apply__nav">',
    '<button type="button" name="back">Back</button>',
    '<button type="submit" name="next">Next</button>',
    '</div>',
    '</form>',
    '</section>',
  ].join('');
}

/** Returns the HTML of one field. A field with a message shows the error state, with the message below its input. */
function renderField({ key, label, type }, value, message) {
  const id = `apply-${key}`;
  const text = escapeHtml(value === undefined || value === null ? '' : String(value));
  const labelHtml = `<label class="apply__label" for="${id}">${escapeHtml(label)}</label>`;
  if (message === undefined) {
    return `<div class="apply__group" data-field="${key}">${labelHtml}<input class="apply__input" id="${id}" name="${key}" type="${type}" value="${text}"></div>`;
  }
  return (
    `<div class="apply__group" data-field="${key}" data-state="error">${labelHtml}` +
    `<input class="apply__input" id="${id}" name="${key}" type="${type}" value="${text}" aria-invalid="true" aria-describedby="${id}-error">` +
    `<p class="apply__message" id="${id}-error">${escapeHtml(message)}</p></div>`
  );
}
